export const presenceColors = [
  '#176caa',
  '#a34383',
  '#a6561b',
  '#51772c',
  '#7154aa',
  '#087f78',
];

export function presenceName(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('user' in value))
    return null;
  const user = value.user;
  if (
    typeof user !== 'object' ||
    user === null ||
    !('name' in user) ||
    typeof user.name !== 'string'
  )
    return null;
  const name = user.name.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30);
  return name || 'Collaborator';
}
