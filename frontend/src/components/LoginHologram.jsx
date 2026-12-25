import { useEffect } from 'react';
import { play } from '../sfx';
import { displayNameOf, initialsOf } from '../userSession';

/*
 * Shown for a moment after a successful sign-in: the user's profile photo (or initials, if no
 * photo was uploaded on the Profile page) materialises as a hologram between two light platforms,
 * next to a profile panel with their name and role. Then onDone() opens the app. Click to skip.
 */
export default function LoginHologram({ user, onDone }) {
  const admin = user?.role === 'admin';
  const name = displayNameOf(user);
  useEffect(() => {
    const quick = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    play('hologram');
    const t = setTimeout(onDone, quick ? 400 : 3300);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className={`holo-login ${admin ? 'is-admin' : ''}`} onClick={onDone} role="status" aria-live="polite">
      <div className="hl-grid" />
      <div className="hl-stage">
        <div className="hl-disc is-top"><i /><i /><i /></div>
        <div className="hl-beam" />
        <div className="hl-figure">
          {user?.avatar
            ? <img src={user.avatar} alt={`${name}'s profile photo`} />
            : <div className="hl-initials" aria-hidden="true"><span>{initialsOf(name)}</span></div>}
          <div className="hl-scan" />
        </div>
        <div className="hl-disc is-bottom"><i /><i /><i /></div>
        {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <span key={i} className="hl-particle" style={{ '--i': i }} />)}
      </div>
      <div className="hl-card">
        <p className="hl-kicker">{admin ? '⚙ ADMINISTRATOR ACCESS' : '👤 OWNER ACCESS'}</p>
        <h2>PROFILE</h2>
        <dl>
          <div><dt>Name</dt><dd>{name}</dd></div>
          <div><dt>Email</dt><dd>{user?.email}</dd></div>
          <div><dt>Role</dt><dd className="hl-role">{admin ? 'Administrator' : 'Shop owner'}</dd></div>
          {user?.previousLoginAt && <div><dt>Previous sign-in</dt><dd>{new Date(user.previousLoginAt).toLocaleString()}</dd></div>}
        </dl>
        <div className="hl-meter"><i /></div>
        <p className="hl-ok">✓ Identity verified · access granted</p>
      </div>
      <p className="hl-hint">Click anywhere to continue</p>
    </div>
  );
}
