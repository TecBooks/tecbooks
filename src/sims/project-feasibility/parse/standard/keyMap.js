export const STANDARD_SHEETS = ['General', 'PREMISES', 'Dictionary']

export function tableStorageKey(sheet, title) {
  return `${sheet} / ${title}`
}
