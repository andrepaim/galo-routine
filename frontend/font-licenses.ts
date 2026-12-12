import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const modules = resolve(dirname(fileURLToPath(import.meta.url)), 'node_modules');
const fonts = ['@fontsource-variable/nunito', '@fontsource/barlow-condensed'];

// build.license only lists packages with bundled JS; the fonts from theme.css need their OFL notices too.
export function fontLicenses(): Plugin {
  return {
    name: 'font-licenses',
    apply: 'build',
    generateBundle() {
      const sections = fonts.map(name => {
        const directory = resolve(modules, name);
        const { version, license } = JSON.parse(readFileSync(resolve(directory, 'package.json'), 'utf8'));
        const text = readFileSync(resolve(directory, 'LICENSE'), 'utf8').trim();
        return `## ${name} - ${version} (${license})\n\n${text}\n`;
      });
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/fonts.md',
        source: `# Font licenses\n\nThe app bundles fonts under the following licenses:\n\n${sections.join('\n')}`,
      });
    },
  };
}
