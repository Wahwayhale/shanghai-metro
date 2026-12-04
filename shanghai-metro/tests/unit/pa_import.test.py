"""PA line imports must fail before mutation when station/direction pairs are incomplete."""
import copy
import importlib.util
import json
import io
from pathlib import Path
import tempfile
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True

SPEC = importlib.util.spec_from_file_location('pa_import', Path(__file__).resolve().parents[2] / 'scripts/build_pa_manifest.py')
PA = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PA)


class PaImportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='metro-pa-test-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / 'input'
        self.audio = self.root / 'pa_audio'
        self.override = self.root / 'overrides'
        self.output = self.root / '61_pa_manifest.js'
        self.original = {'2': {'保留站': {'next': [['02号线/keep.mp3', 9, '终点', 'L']]}}, '11': {}}
        self.output.write_text('/* keep runtime */\nconst PA_DATA = ' + json.dumps(self.original, ensure_ascii=False) + ';\nfunction untouched() { return 42; }\n', encoding='utf-8')
        for name, value in [('DEST_AUDIO', str(self.audio)), ('OUT_JS', str(self.output)), ('OVERRIDE_DIR', str(self.override))]:
            mock = patch.object(PA, name, value)
            mock.start()
            self.addCleanup(mock.stop)
        mock = patch.object(PA, 'resolve_ffmpeg', return_value='ffmpeg')
        mock.start()
        self.addCleanup(mock.stop)
        mock = patch.object(PA, 'mp3_duration', return_value=12.34)
        self.duration = mock.start()
        self.addCleanup(mock.stop)
        for folder in ['下一站', '到站']:
            (self.source / folder).mkdir(parents=True)

    def pair(self, station='康恒路', dest='嘉定北', content=b'new-voice'):
        for index, folder in enumerate(['下一站', '到站'], 1):
            (self.source / folder / f'{index:02}_{station}_{folder}_往{dest}.mp3').write_bytes(content)

    def run_import(self):
        PA.import_line_source('11', str(self.source))
        return PA.read_manifest_data()[2]

    def test_import_preserves_other_lines_runtime_and_legacy(self):
        self.pair()
        self.audio.mkdir()
        legacy = self.audio / 'legacy.mp3'
        legacy.write_bytes(b'old')
        data = self.run_import()
        self.assertEqual(data['2'], self.original['2'])
        self.assertEqual(legacy.read_bytes(), b'old')
        self.assertIn('function untouched() { return 42; }', self.output.read_text(encoding='utf-8'))
        self.assertEqual(data['11']['康恒路']['next'][0][3], '')
        before = self.output.read_bytes()
        PA.apply_overrides()
        self.assertEqual(self.output.read_bytes(), before)
        self.assertNotIn(b'\r', (self.override / '11.json').read_bytes())

    def test_same_size_new_audio_is_copied_by_hash(self):
        self.pair(content=b'first')
        self.run_import()
        self.pair(content=b'later')
        data = self.run_import()
        clip = self.audio / data['11']['康恒路']['next'][0][0]
        self.assertEqual(clip.read_bytes(), b'later')

    def test_missing_pair_makes_no_writes(self):
        self.pair()
        next((self.source / '到站').iterdir()).unlink()
        before = self.output.read_bytes()
        with self.assertRaisesRegex(ValueError, 'both next and arrival'):
            self.run_import()
        self.assertEqual(self.output.read_bytes(), before)
        self.assertFalse(self.override.exists())
        self.assertFalse(self.audio.exists())

    def test_existing_branch_cannot_silently_disappear(self):
        self.pair('嘉定新城', '嘉定北')
        original = copy.deepcopy(self.original)
        original['11'] = {'嘉定新城': {'next': [['old.mp3', 10, '花桥', 'R']], 'arr': [['old-arr.mp3', 8, '花桥', 'R']]}}
        self.output.write_text('const PA_DATA = ' + json.dumps(original) + ';\n', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'station/direction/kind'):
            self.run_import()
        self.assertFalse(self.audio.exists())

    def test_terminal_and_door_flags_are_separate_from_through(self):
        self.pair('三林', '三林【小交路】')
        self.pair('三林', '嘉定北')
        original = copy.deepcopy(self.original)
        original['11'] = {'三林': {kind: [['terminal-' + kind, 10, '三林', 'TB'], ['through-' + kind, 8, '嘉定北', 'L']] for kind in ['next', 'arr']}}
        self.output.write_text('const PA_DATA = ' + json.dumps(original) + ';\n', encoding='utf-8')
        data = self.run_import()
        for clips in data['11']['三林'].values():
            self.assertEqual({clip[2]: clip[3] for clip in clips}, {'三林': 'TB', '嘉定北': 'L'})

    def test_decode_failure_does_not_copy_any_audio(self):
        self.pair()
        self.duration.side_effect = ValueError('decode failed')
        with self.assertRaisesRegex(ValueError, 'decode failed'):
            self.run_import()
        self.assertFalse(self.audio.exists())
        self.assertFalse(self.override.exists())

    def test_kind_folder_mismatch_rejected(self):
        self.pair()
        next((self.source / '下一站').iterdir()).rename(self.source / '下一站' / '01_康恒路_到站_往嘉定北.mp3')
        with self.assertRaisesRegex(ValueError, 'Unrecognized'):
            self.run_import()

    def test_terminal_suffix_must_match_destination(self):
        self.pair()
        next((self.source / '到站').iterdir()).rename(self.source / '到站' / '02_康恒路_到站_往嘉定北_终点站清客.mp3')
        with self.assertRaisesRegex(ValueError, 'Terminal filename'):
            self.run_import()

    def test_changed_audio_hash_rejected_without_manifest_write(self):
        self.pair()
        data = self.run_import()
        before = self.output.read_bytes()
        (self.audio / data['11']['康恒路']['next'][0][0]).write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError, 'hash mismatch'):
            PA.apply_overrides()
        self.assertEqual(self.output.read_bytes(), before)

    def test_override_paths_must_stay_in_audio_root(self):
        self.pair()
        self.run_import()
        receipt_file = self.override / '11.json'
        receipt = json.loads(receipt_file.read_text(encoding='utf-8'))
        receipt['stations']['康恒路']['next'][0][0] = '11号线/../../../outside.mp3'
        receipt_file.write_text(json.dumps(receipt), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'escapes the audio root'):
            PA.apply_overrides()

    def station_receipt(self):
        self.pair()
        self.run_import()
        receipt_file = self.override / '11.json'
        receipt = json.loads(receipt_file.read_text(encoding='utf-8'))
        receipt['scope'] = 'stations'
        receipt_file.write_text(json.dumps(receipt), encoding='utf-8')
        return receipt_file, receipt

    def test_station_override_preserves_other_stations_and_lines(self):
        self.station_receipt()
        data = PA.read_manifest_data()[2]
        data['11']['保留站'] = {'next': [['keep-next.mp3', 8, '嘉定北', 'L']],
                               'arr': [['keep-arr.mp3', 7, '嘉定北', 'L']]}
        self.output.write_text('const PA_DATA = ' + json.dumps(data) + ';\n', encoding='utf-8')
        PA.apply_overrides()
        updated = PA.read_manifest_data()[2]
        self.assertEqual(updated, data)
        before = self.output.read_bytes()
        PA.apply_overrides()
        self.assertEqual(self.output.read_bytes(), before)

    def test_station_override_survives_full_csv_regeneration(self):
        _, receipt = self.station_receipt()
        (self.source / '全线报站切分清单.csv').write_text(
            '线路,站名,类型,方向/备注,转写文本,输出相对路径,时长(s)\n'
            '11号线,保留站,下一站,往嘉定北,下一站保留站,11号线/keep.mp3,9\n', encoding='utf-8-sig')
        with patch.object(PA, 'SRC_ROOT', str(self.source)):
            PA.build_manifest()
        data = PA.read_manifest_data()[2]
        self.assertEqual(data['11']['康恒路'], receipt['stations']['康恒路'])
        self.assertEqual(data['11']['保留站']['next'][0][0], '11号线/keep.mp3')

    def test_unknown_override_scope_rejected_without_manifest_write(self):
        receipt_file, receipt = self.station_receipt()
        receipt['scope'] = 'statons'
        receipt_file.write_text(json.dumps(receipt), encoding='utf-8')
        before = self.output.read_bytes()
        with self.assertRaisesRegex(ValueError, 'scope'):
            PA.apply_overrides()
        self.assertEqual(self.output.read_bytes(), before)

    def recut_recipe(self):
        receipt_file, receipt = self.station_receipt()
        source = self.root / 'original.mp3'
        source.write_bytes(b'original recording')
        receipt['recuts'] = {'康恒路': {'source': {'sha256': PA.file_sha256(source)},
                                      'ranges': {'next': [1, 13], 'arr': [13, 25]}}}
        receipt_file.write_text(json.dumps(receipt), encoding='utf-8')
        return source, receipt_file, receipt

    def test_recut_rejects_wrong_original_before_writing(self):
        source, _, _ = self.recut_recipe()
        source.write_bytes(b'wrong recording')
        before = self.output.read_bytes()
        with self.assertRaisesRegex(ValueError, 'source hash mismatch'):
            PA.recut_station('11', '康恒路', str(source))
        self.assertEqual(self.output.read_bytes(), before)

    def test_recut_rejects_gap_overlap_nonfinite_and_traversal(self):
        source, receipt_file, receipt = self.recut_recipe()
        for ranges in [{'next': [1, 13], 'arr': [12, 25]},
                       {'next': [1, 13], 'arr': [14, 25]},
                       {'next': [-1, 13], 'arr': [13, 25]},
                       {'next': [1, 13], 'arr': [13, float('inf')]}]:
            receipt['recuts']['康恒路']['ranges'] = ranges
            receipt_file.write_text(json.dumps(receipt), encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'range'):
                PA.recut_station('11', '康恒路', str(source))
        receipt['recuts']['康恒路']['ranges'] = {'next': [1, 13], 'arr': [13, 25]}
        receipt['stations']['康恒路']['arr'][0][0] = '11号线/../../outside.mp3'
        receipt_file.write_text(json.dumps(receipt), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'escapes'):
            PA.recut_station('11', '康恒路', str(source))

    def test_recut_decodes_both_before_replacing_any_clip(self):
        source, _, receipt = self.recut_recipe()
        before = {c[0]: (self.audio / c[0]).read_bytes()
                  for clips in receipt['stations']['康恒路'].values() for c in clips}
        def encode(command, **kwargs):
            Path(command[-1]).write_bytes(b'recut recording')
        self.duration.side_effect = [12, ValueError('second clip decode failed')]
        with patch.object(PA.subprocess, 'run', side_effect=encode):
            with self.assertRaisesRegex(ValueError, 'second clip decode failed'):
                PA.recut_station('11', '康恒路', str(source))
        for rel, data in before.items():
            self.assertEqual((self.audio / rel).read_bytes(), data)
        self.assertEqual(source.read_bytes(), b'original recording')

    def test_recut_updates_hash_duration_and_preserves_original(self):
        source, receipt_file, _ = self.recut_recipe()
        def encode(command, **kwargs):
            self.assertIn('libmp3lame', command)
            Path(command[-1]).write_bytes(b'recut recording')
        self.duration.return_value = 12
        with patch.object(PA.subprocess, 'run', side_effect=encode):
            PA.recut_station('11', '康恒路', str(source))
        receipt = json.loads(receipt_file.read_text(encoding='utf-8'))
        for clips in receipt['stations']['康恒路'].values():
            for clip in clips:
                self.assertEqual(clip[1], 12)
                self.assertEqual(receipt['sha256'][clip[0]], PA.file_sha256(self.audio / clip[0]))
        self.assertEqual(source.read_bytes(), b'original recording')
        self.assertNotIn(b'\r', receipt_file.read_bytes())

    def test_csv_generation_reapplies_new_line_receipt(self):
        self.pair()
        imported = self.run_import()['11']
        (self.source / '全线报站切分清单.csv').write_text('线路,站名,类型,方向/备注,转写文本,输出相对路径,时长(s)\n02号线,保留站,下一站,往终点,下一站保留站,02号线/keep.mp3,9\n', encoding='utf-8-sig')
        with patch.object(PA, 'SRC_ROOT', str(self.source)), patch('sys.stdout', new_callable=io.StringIO) as output:
            PA.build_manifest()
        self.assertIn('clips=3', output.getvalue())
        data = PA.read_manifest_data()[2]
        self.assertEqual(data['11'], imported)
        self.assertNotIn(b'\r', self.output.read_bytes())
        self.assertEqual(data['2']['保留站']['next'][0][0], '02号线/keep.mp3')


if __name__ == '__main__':
    unittest.main()
