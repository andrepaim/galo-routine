#!/usr/bin/env python3
"""Compile the Pronto program and package Omnishell's phone projections."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
OMNISHELL_COMMIT = 'fccb2e668fe8767ae5bc295374c933fec72b6198'
OMNISHELL_FILES = {
    'project-native.ts': 'da1d908e7ee09a3589adcdf57b27c39c20ee301600af3a4d911903ca052ed7fe',
    'load-shell.ts': '00d6d05a7e318bcf4828cdc57e3a0b7b56ef5503a6e626a1b6bb7a908f699fa8',
}


def run(*args):
    return subprocess.check_output(args, cwd=ROOT)


def projector():
    if os.environ.get('OMNISHELL_SRC'):
        directory = Path(os.environ['OMNISHELL_SRC']).resolve()
    else:
        cache = Path(os.environ.get('XDG_CACHE_HOME', Path.home() / '.cache'))
        directory = cache / 'galo-routine' / OMNISHELL_COMMIT
        directory.mkdir(parents=True, exist_ok=True)
    for name, digest in OMNISHELL_FILES.items():
        path = directory / name
        if not path.exists() and not os.environ.get('OMNISHELL_SRC'):
            url = f'https://raw.githubusercontent.com/bonisoft3/omnishell/{OMNISHELL_COMMIT}/{name}'
            with urlopen(url, timeout=30) as response:
                source = response.read()
            if hashlib.sha256(source).hexdigest() != digest:
                raise SystemExit(f'Invalid download of {name}')
            path.write_bytes(source)
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise SystemExit(f'Unexpected Omnishell source in {path}')
    return directory / 'project-native.ts'


def style_card(node, styles, seen, image_uris):
    key = node.get('id')
    if key in styles:
        node.update(styles[key])
        seen.add(key)
    for background in node.get('background', []):
        if background['type'] == 'image':
            background['image_url'] = image_uris[background['image_url']]
    for child in node.get('items', []):
        style_card(child, styles, seen, image_uris)


def compile_assets():
    cue = os.environ.get('CUE', 'cue')
    deno = os.environ.get('DENO', 'deno')
    if run(cue, 'version').splitlines()[0] != b'cue version v0.18.0':
        raise SystemExit('Install CUE v0.18.0.')
    if not run(deno, '--version').startswith(b'deno 2.9.7 '):
        raise SystemExit('Install Deno 2.9.7.')
    run(cue, 'mod', 'tidy', '--check')
    run(cue, 'vet', '-c')
    product = run(cue, 'export', '-e', 'android')
    app = json.loads(run(cue, 'export', '-e', 'code'))
    if hashlib.sha256((ROOT / 'ir.html').read_bytes()).hexdigest() != app['meta']['ir']['sha256']:
        raise SystemExit('The IR and program.cue disagree on the IR digest.')
    styles = json.loads(run(cue, 'export', '-e', 'cardStyles'))
    illustrations = {
        'atletico-badge.svg': ROOT.parent / 'frontend/public/atletico-badge.svg',
        **{image.name: image for image in (ROOT / 'shell/art').glob('*.svg')},
    }
    image_uris = {name: 'data:image/svg+xml;base64,' + base64.b64encode(path.read_bytes()).decode()
                  for name, path in illustrations.items()}
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        screen_dir = stage / 'shell/screens'
        screen_dir.mkdir(parents=True)
        (stage / 'shell/shell.json').write_bytes(run(cue, 'export', '-e', 'shell'))
        (stage / 'shell/design.css').write_bytes(run(cue, 'export', '-e', 'designCss', '--out', 'text'))
        for name, screen in app['surface']['screens'].items():
            markup = screen['markup']
            for filename, uri in image_uris.items():
                markup = markup.replace(f'src="{filename}"', f'src="{uri}"')
            (screen_dir / f'{name}.html').write_text(markup)
        projection = json.loads(run(deno, 'run', '--no-config', '--allow-read', str(projector()), str(stage)))
    cards = {}
    for name, screen in projection['screens'].items():
        card = screen['divkit']
        rules = styles.get(name, {})
        seen = set()
        style_card(card['card']['states'][0]['div'], rules, seen, image_uris)
        if seen != set(rules):
            raise SystemExit(f'{name}: absent node IDs {set(rules) - seen}')
        cards[name] = card
    if set(cards) != set(app['surface']['screens']):
        raise SystemExit('An Omnishell screen is missing from the native projection.')
    return {
        'generated/galo.json': product,
        'generated/cards.json': (json.dumps(cards, ensure_ascii=False, separators=(',', ':')) + '\n').encode(),
        'generated-spark/view.json': run(cue, 'export', '-e', 'sparkAndroid'),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='verify the packaged artifacts without modifying them')
    args = parser.parse_args()
    assets = compile_assets()
    for name, data in assets.items():
        target = ROOT / name
        if args.check:
            if not target.is_file() or target.read_bytes() != data:
                raise SystemExit(f'Stale generated artifact: {target}')
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    print(f'{"Verified" if args.check else "Generated"} {", ".join(assets)}')


if __name__ == '__main__':
    main()
