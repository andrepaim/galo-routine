"""The reviewed Pronto documents and the packaged artifacts the official clients read."""
import hashlib
import json
from pathlib import Path
import unittest

from generate import acceptance_ids, read_ir

ROOT = Path(__file__).resolve().parent


class ProductContract(unittest.TestCase):
    def test_the_ir_cites_the_current_brief_and_every_criterion(self):
        ir = read_ir()
        self.assertEqual(ir.brief, hashlib.sha256((ROOT / 'brief.md').read_bytes()).hexdigest())
        ids = acceptance_ids()
        self.assertEqual(len(ids), len(set(ids)))
        cited = {name for screen in ir.screens.values() for path in screen['paths'].values() for name in path['accepts']}
        self.assertEqual(cited, set(ids))
        for name, screen in ir.screens.items():
            for path in screen['paths'].values():
                self.assertLessEqual(set(path['states']), set(screen['states']), name)
            self.assertTrue((ROOT / f'shell/screens/{name}.html').is_file(), name)

    def test_tailwind_reads_the_full_official_palette(self):
        colors = json.loads((ROOT / 'generated-spark/design.json').read_text())
        self.assertEqual(set(colors), {'pitch', 'surface', 'raised', 'chalk', 'mist', 'ash', 'gold', 'secondary', 'danger'})
        self.assertEqual(set(colors['gold']), {'DEFAULT', 'edge', 'ink', 'soft', 'soft-border'})
        tailwind = (ROOT.parent / 'frontend/tailwind.config.js').read_text()
        self.assertIn('pronto/generated-spark/design.json', tailwind)

    def test_android_labels_cover_every_today_block(self):
        view = json.loads((ROOT / 'generated-spark/view.json').read_text())
        self.assertEqual([block['kind'] for block in view['today']['blocks']], ['masthead', 'balance', 'tasks'])
        self.assertIn('%1$s', view['today']['blocks'][0]['label'])


if __name__ == '__main__':
    unittest.main()
