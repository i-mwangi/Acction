const families = [
  ['plant manager','factory manager','site manager','manufacturing manager','plant director'],
  ['director of operations','operations director','head of operations','director operations'],
  ['vp of operations','vp operations','vice president of operations','vice president operations','vp of manufacturing','vice president of manufacturing','chief operating officer','coo']
];
const normalize = (value:string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export function expandRoles(roles:string[]) {
  const normalized = roles.map(normalize).filter(Boolean);
  return [...new Set([...normalized, ...families.filter(group=>group.some(role=>normalized.includes(role))).flat()])];
}

export function matchesRole(title:string, roles:string[]) {
  const value = ' '+normalize(title)+' ';
  return expandRoles(roles).some(role=>value.includes(' '+role+' '));
}
