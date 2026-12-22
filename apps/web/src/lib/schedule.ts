const clock = (hour: number, minute: number) => new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

/** Plain words for the common schedules. Anything else stays as Hermes wrote it. */
export function describeSchedule(schedule: string): string {
  const interval = /^every (\d+)m$/.exec(schedule)
  if (interval) {
    const minutes = Number(interval[1])
    const [n, unit] = minutes % 1440 === 0 ? [minutes / 1440, "day"] : minutes % 60 === 0 ? [minutes / 60, "hour"] : [minutes, "minute"]
    return n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`
  }
  const cron = /^(\d+) (\d+) \* \* (\*|[0-7]|1-5)$/.exec(schedule)
  if (!cron) return schedule
  const day = cron[3] === "*" ? "Every day" : cron[3] === "1-5" ? "Weekdays" : `Every ${DAYS[Number(cron[3])]}`
  return `${day} at ${clock(Number(cron[2]), Number(cron[1]))}`
}
