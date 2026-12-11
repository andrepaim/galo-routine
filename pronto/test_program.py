"""Native asset acceptance against the product's public paths."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent


def tree(node):
    yield node
    for child in node.get('items', []):
        yield from tree(child)


class IR(HTMLParser):
    def __init__(self):
        super().__init__()
        self.screens = {}
        self.ids = []
        self.brief_digest = None

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if 'id' in attrs:
            self.ids.append(attrs['id'])
        if attrs.get('data-kind') == 'screen':
            self.screens[attrs['id']] = attrs['data-route']
        if attrs.get('name') == 'pronto-brief-sha256':
            self.brief_digest = attrs.get('content')


class ProductContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.program = json.loads((ROOT / 'generated/galo.json').read_text())
        cls.cards = json.loads((ROOT / 'generated/cards.json').read_text())
        cls.edges = cls.program['transitions']

    def test_every_screen_appears_in_reviewed_ir_and_native_cards(self):
        ir = IR()
        ir.feed((ROOT / 'ir.html').read_text())
        self.assertEqual(ir.brief_digest, hashlib.sha256((ROOT / 'brief.md').read_bytes()).hexdigest())
        self.assertEqual(len(ir.ids), len(set(ir.ids)))
        routes = {name: page['route'] for name, page in self.program['screens'].items()}
        self.assertEqual(ir.screens, routes)
        self.assertEqual(set(self.cards), set(routes))
        self.assertEqual({name: card['card']['omnishell_meta']['route'] for name, card in self.cards.items()}, routes)

    def test_child_and_parent_paths(self):
        state = self.program['initial']
        self.assertEqual(state, 'today')
        for event, expected in [('complete', 'celebration'), ('advance', 'news'), ('dismiss', 'today')]:
            state = self.edges[state][event]
            self.assertEqual(state, expected)
        self.assertEqual(self.edges['news']['back'], 'today')
        self.assertTrue(0 < self.program['celebrationDelayMs'] <= 3000)
        # Every graph entry to a privileged area requires the unlock event at PIN.
        parent = {'review', 'manage', 'periods'}
        entries = {(source, event) for source, edges in self.edges.items()
                   for event, target in edges.items() if target in parent and source not in parent}
        self.assertEqual(entries, {('pin', 'unlock')})
        for screen in parent:
            self.assertEqual(self.edges[screen]['lock'], 'today')

    def test_spark_projects_only_the_read_only_today_blocks(self):
        spark = json.loads((ROOT / 'generated-spark/view.json').read_text())
        self.assertEqual(set(spark), {'title', 'colors', 'typography', 'today'})
        self.assertEqual(spark['today']['title'], self.program['screens']['today']['title'])
        self.assertEqual(spark['colors'], self.program['colors'])
        blocks = spark['today']['blocks']
        self.assertEqual([block['kind'] for block in blocks], ['masthead', 'balance', 'tasks'])
        for block in blocks:
            self.assertEqual(set(block), {'kind', 'label'})

    def test_news_card_can_be_hydrated_and_dismissed_without_network(self):
        cards = {
            'news': ({'{headline}', '{byline}', '{summary}'}, 'today'),
            'celebration': ({'{taskName}', '{taskStars}', '{winProgress}', '{submissionState}'}, 'news')
        }
        for screen, (expected_bindings, destination) in cards.items():
            nodes = list(tree(self.cards[screen]['card']['states'][0]['div']))
            bindings = {n['text'] for n in nodes if n.get('text', '').startswith('{')}
            self.assertEqual(bindings, expected_bindings)
            images = [n['image_url'] for n in nodes if n.get('type') == 'image']
            self.assertTrue(images)
            images.extend(bg['image_url'] for n in nodes for bg in n.get('background', [])
                          if bg.get('type') == 'image')
            for image in images:
                self.assertTrue(image.startswith('data:image/svg+xml;base64,'))
            actions = [a['url'] for n in nodes for a in n.get('actions', [])]
            self.assertEqual(actions, ['pronto://event/NAVIGATE?screen=' + destination])
        self.assertEqual(self.program['newsFallback']['source'], '')
        self.assertEqual(self.program['newsFallback']['date'], '')
        self.assertEqual(self.program['newsFallback']['url'], '')


if __name__ == '__main__':
    unittest.main()
