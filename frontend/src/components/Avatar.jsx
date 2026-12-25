import { displayNameOf, initialsOf } from '../userSession';

const SIZES = {
  sm: 'h-7 w-7 rounded-lg text-xs',
  md: 'h-9 w-9 rounded-xl text-xs',
  lg: 'h-12 w-12 rounded-xl text-base',
  xl: 'h-24 w-24 rounded-2xl text-2xl',
};

/** Profile photo if the user has one, otherwise their initials on a teal tile. */
export default function Avatar({ user, size = 'md', className = '' }) {
  const name = displayNameOf(user);
  const base = `${SIZES[size] || SIZES.md} shrink-0 overflow-hidden ${className}`;
  if (user?.avatar) {
    return <img src={user.avatar} alt={`${name}'s profile photo`} className={`${base} object-cover`} />;
  }
  return (
    <div className={`${base} flex items-center justify-center bg-teal-700 font-bold text-onaccent`} aria-hidden="true">
      {initialsOf(name)}
    </div>
  );
}
