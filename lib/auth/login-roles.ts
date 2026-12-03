export const loginRoles = [
  { id: 'admin', label: 'Admin' },
  { id: 'client', label: 'Client' },
  { id: 'staff', label: 'Staff' },
] as const

export type LoginRole = typeof loginRoles[number]['id']

export function isLoginRole(value: unknown): value is LoginRole {
  return loginRoles.some(role => role.id === value)
}
