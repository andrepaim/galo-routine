const number = new Intl.NumberFormat('pt-BR');

/** "1.250" */
export function formatNumber(value: number) {
  return number.format(value);
}

/** "estrela" for one (or minus one), "estrelas" otherwise. */
export function starUnit(value: number) {
  return Math.abs(value) === 1 ? 'estrela' : 'estrelas';
}

/** px to rem at the default 16 px root, so sizes follow the system text scale. */
export function rem(px: number) {
  return `${px / 16}rem`;
}
