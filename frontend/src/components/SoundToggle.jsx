import { useEffect, useState } from 'react';
import { onSoundChange, setSound, soundOn } from '../sfx';

/** Header switch: turns the animation sound effects on/off (saved in this browser). */
export default function SoundToggle() {
  const [on, setOn] = useState(soundOn());
  useEffect(() => onSoundChange(setOn), []);
  return (
    <button type="button" className={`snd-toggle ${on ? '' : 'is-off'}`} onClick={() => setSound(!on)}
            aria-pressed={on} title={on ? 'Animation sounds on - click to mute' : 'Animation sounds off - click to turn on'}
            aria-label={on ? 'Mute animation sounds' : 'Turn on animation sounds'}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        {on ? <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /> : <path d="M16 9l5 6M21 9l-5 6" />}
      </svg>
    </button>
  );
}
