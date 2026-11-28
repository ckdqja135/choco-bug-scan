import { useState } from 'react';

export type Patient = { name: string; dob: string };

// Keeps the birth date as YYYY-MM-DD while typing digits
const formatDob = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 4), d.slice(4, 6), d.slice(6)].filter(Boolean).join('-');
};

export default function Intro({ onStart, hint }: { onStart: (p: Patient) => void; hint?: string }) {
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');

  return (
    <div className="intro">
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          onStart({ name: name.trim() || 'PATIENT', dob });
        }}
      >
        <h1>뱃속 검사</h1>
        <p className="sub">초음파로 배 속을 살펴봐요</p>
        <label>
          이름
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          생년월일
          <input
            inputMode="numeric"
            placeholder="YYYY-MM-DD"
            maxLength={10}
            value={dob}
            onChange={(e) => setDob(formatDob(e.target.value))}
          />
        </label>
        <button type="submit">검사 시작</button>
        {hint && <p className="hint">{hint}</p>}
      </form>
    </div>
  );
}
