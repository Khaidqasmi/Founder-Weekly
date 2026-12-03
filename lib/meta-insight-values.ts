export function metaPurchaseRevenue(values: unknown): number {
  if (!Array.isArray(values)) return 0
  for (const type of ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_conversion.purchase']) {
    const value = Number(values.find(row => row?.action_type === type)?.value)
    if (Number.isFinite(value) && value > 0) return value
  }
  return 0
}
