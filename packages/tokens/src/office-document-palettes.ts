/** Palette values used to make in-app previews match generated Office files. */
export const OFFICE_WORKBOOK_THEMES = {
  executive: { accent: '#355C8C', ink: '#172E4D' },
  modern: { accent: '#087F8C', ink: '#12343B' },
  analytical: { accent: '#516777', ink: '#263442' },
} as const;

export const OFFICE_WORKBOOK_SERIES = [
  '#E7AD52', '#7A91AC', '#62B7A6', '#C67E6F', '#9B86BD', '#5A6F7E', '#B5C76C',
] as const;

export const OFFICE_WORKBOOK_CANVAS = {
  muted: '#607185', surface: '#FFFFFF', soft: '#F4F6F9', line: '#D7E0EB',
} as const;

export const OFFICE_DOCUMENT_THEMES = {
  executive: { accent: '#203D60', text: '#263547', muted: '#64748B', surface: '#F0F4F8', line: '#D7E0EB', paper: '#FFFFFF' },
  modern: { accent: '#126B61', text: '#193A36', muted: '#536D68', surface: '#EDF5F2', line: '#CFDFDA', paper: '#FFFFFF' },
  minimal: { accent: '#343B45', text: '#252A32', muted: '#626974', surface: '#F3F4F6', line: '#DCE0E5', paper: '#FFFFFF' },
} as const;
