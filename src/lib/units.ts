export const DPI = 300
export const CM_PER_INCH = 2.54

export const cmToPx = (cm: number, dpi = DPI) => Math.round((cm / CM_PER_INCH) * dpi)
export const inchToPx = (inch: number, dpi = DPI) => Math.round(inch * dpi)
