# Enrollment boundaries

- Department presentation uses `department-presentation.ts` for tenant-owned serial ordering and deduplicated live membership; canonical lifecycle history overrides stale account links without mutating saved records.

- Attendance display/save and dashboard populations resolve tenant-owned academic-year enrollments through year-roster rules; current counts require an active unlocked year so promotion cannot mix years.
- Student reports place each student by the enrollment of the academic year overlapping the window (join date only if unenrolled), so promoted years never mix.

- Chairperson student codes are allocated and legacy CP codes upgraded in `chairperson-student.ts` during tenant initialization; same-school account links provide read-only appointment history and protected profile controls, never department permissions.

- School Office defaults and Chairperson presentation are derived in `school-office.ts` from tenant-owned canonical lifecycle records; initialization is additive and never revives ended appointments, and stored account roles/credentials remain unchanged.
- Both session presentation and scoped store mutations resolve the same Office actor, so termination/transfer revokes Chairperson powers immediately, including offline replay.
