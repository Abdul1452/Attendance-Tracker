export const STATUSES = ['Present', 'Absent', 'Late', 'Excused'] as const
export type AttendanceStatus = (typeof STATUSES)[number]

/** CSS modifier for a status pill: present, late, absent, excused or pending. */
export const statusClass = (status?: string) => (status ? status.toLowerCase() : 'pending')
