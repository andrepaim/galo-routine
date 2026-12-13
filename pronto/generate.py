#!/usr/bin/env python3
"""Check the Pronto program against its reviewed IR and export what the official clients read."""
import argparse
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent


def run(*args):
    return subprocess.check_output(args, cwd=ROOT)


class IR(HTMLParser):
    """Screens, states and paths declared by ir.html."""

    def __init__(self):
        super().__init__()
        self.brief = None
        self.screens = {}
        self._paths_of = None

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if attrs.get('name') == 'pronto-brief-sha256':
            self.brief = attrs.get('content')
        kind = attrs.get('data-kind')
        if kind == 'screen':
            self.screens[attrs['id']] = {'route': attrs['data-route'], 'states': [], 'paths': {}}
        elif kind == 'state':
            self.screens[attrs['data-of']]['states'].append(attrs['data-state'])
        elif kind == 'paths':
            self._paths_of = attrs['data-of']

    def handle_data(self, data):
        if self._paths_of:
            self.screens[self._paths_of]['paths'] = json.loads(data)
            self._paths_of = None


def read_ir():
    ir = IR()
    ir.feed((ROOT / 'ir.html').read_text())
    return ir


def acceptance_ids():
    return re.findall(r'\{#(accept-[a-z-]+)\}', (ROOT / 'acceptance.md').read_text())


def compile_assets():
    cue = os.environ.get('CUE', 'cue')
    if run(cue, 'version').splitlines()[0] != b'cue version v0.18.0':
        raise SystemExit('Install CUE v0.18.0.')
    run(cue, 'mod', 'tidy', '--check')
    run(cue, 'vet', '-c')
    ir = read_ir()
    if ir.brief != hashlib.sha256((ROOT / 'brief.md').read_bytes()).hexdigest():
        raise SystemExit('ir.html was reviewed against a different brief.md.')
    digest = json.loads(run(cue, 'export', '-e', 'code.meta.ir.sha256'))
    if hashlib.sha256((ROOT / 'ir.html').read_bytes()).hexdigest() != digest:
        raise SystemExit('The IR and program.cue disagree on the IR digest.')
    if json.loads(run(cue, 'export', '-e', 'screens')) != ir.screens:
        raise SystemExit('program.cue and ir.html declare different screens, states or paths.')
    accepted = {name for screen in ir.screens.values() for path in screen['paths'].values() for name in path['accepts']}
    if accepted != set(acceptance_ids()):
        raise SystemExit('Every acceptance criterion needs exactly the paths that cite it.')
    return {
        'generated-spark/view.json': run(cue, 'export', '-e', 'sparkAndroid'),
        'generated-spark/design.json': run(cue, 'export', '-e', 'officialColors'),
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
