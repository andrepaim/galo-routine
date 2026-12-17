/** The same original football and star as the Android launcher. */
export function Ball({ size = 44 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="19 18 70 70" fill="var(--canvas)">
    <circle cx="52" cy="56" r="27" stroke="var(--canvas)" strokeWidth="2" fill="#fff" />
    <path fill="var(--accent)" d="M27 63Q60 78 70 38A26 26 0 1 1 27 63Z" />
    <path d="M52 45 62.5 52 58.5 65H45.5L41.5 52Z M42 31Q52 26 62 31L60 35 52 39 44 35Z M25 57Q24 46 32 39L36 49 30 57Z M38 79V71L48 76 49 83Z M66 79V71L56 76 55 83Z M79 57Q80 46 72 39L68 49 74 57Z" />
    <path stroke="var(--canvas)" strokeWidth="2" d="M52 36V49M31 48 44 53M60 53 73 48M47 63 37 73M57 63 67 73" />
    <path fill="#ffcb48" stroke="var(--canvas)" strokeWidth="3" strokeLinejoin="round" d="M68 25 73 34 83 36 76 43 77.5 53 68 48 58.5 53 60 43 53 36 63 34Z" />
  </svg>;
}

export function Brand() {
  return <div className="rc-brand"><Ball /><span>Rotina de <b>Craque</b></span></div>;
}

export function Stadium() {
  return <div className="rc-stadium" aria-hidden="true">
    <svg viewBox="0 0 340 170" fill="none">
      <g stroke="var(--accent)" strokeWidth="1.5" opacity=".55">
        <ellipse cx="170" cy="90" rx="153" ry="51" transform="rotate(-15 170 90)" strokeDasharray="5 5"/>
        <path d="M5 118 102 89M69 148 147 123M173 42 263 14" strokeWidth="4"/>
      </g>
      <g fill="#ffcb48"><path d="M70 24l4 14 13 4-13 4-4 14-4-14-13-4 13-4Z M270 98l3 10 10 3-10 3-3 10-3-10-10-3 10-3Z"/>
        <circle cx="38" cy="82" r="3"/><circle cx="303" cy="54" r="4"/>
      </g>
      <ellipse cx="166" cy="155" rx="65" ry="6" fill="#071122" opacity=".55"/>
    </svg>
    <Ball size={155} />
  </div>;
}
