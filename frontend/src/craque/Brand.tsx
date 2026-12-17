import { useId } from 'react';

/** Gol do Dia, the same ball and check as the Android launcher. */
export function Ball({ size = 44 }: { size?: number }) {
  const id = useId();
  return <svg aria-hidden="true" width={size} height={size} viewBox="10 10 180 180" fill="none">
    <defs>
      <clipPath id={id + 'ball'}><circle r="60" /></clipPath>
      <linearGradient id={id + 'panel'} x2="0" y2="1">
        <stop stopColor="#243a6c" /><stop offset="1" stopColor="#090f30" />
      </linearGradient>
      <linearGradient id={id + 'gold'} x2=".2" y2="1">
        <stop stopColor="#fff896" /><stop offset=".5" stopColor="#ffe02a" /><stop offset="1" stopColor="#ffa013" />
      </linearGradient>
    </defs>
    <path stroke="#689bff" opacity=".4" strokeLinecap="round" strokeWidth="5" d="M21 121L49 97M40 134L56 119M25 96L47 76" />
    <g transform="translate(97 89) rotate(-16)" clipPath={`url(#${id}ball)`} fill={`url(#${id}panel)`}>
      <circle r="60" fill="#fff" />
      <path d="M-62 5Q-34 45 8 31T47-45L76 70H-68Z" fill="#d1e7ff" />
      <path d="M-55 34Q29 79 60-21L70 72H-60Z" fill="#8caff0" />
      {[0, 72, 144, 216, 288].map(angle => <g key={angle} transform={`rotate(${angle})`}>
        <path d="M0-18V-46" stroke="#0b1735" strokeWidth="4" />
        <path d="M-24-58L-17-47 0-40 17-47 24-58V-65H-24Z" />
      </g>)}
      <path d="M0-24L23-7 14 20H-14L-23-7Z" stroke="#101c3d" strokeWidth="2" strokeLinejoin="round" />
    </g>
    <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M81 127L109 151 165 90" stroke="#0a1432" strokeWidth="36" />
      <path d="M81 127L109 151 165 90" stroke={`url(#${id}gold)`} strokeWidth="22" />
    </g>
    <path fill="#ffd431" d="M151 35Q152 44 159 45Q152 46 151 55Q150 46 143 45Q150 44 151 35Z" />
    <path fill="#fff" d="M46 143Q47 149 52 150Q47 151 46 157Q45 151 40 150Q45 149 46 143Z" />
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
