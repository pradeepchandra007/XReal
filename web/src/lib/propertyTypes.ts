// Display labels for property types.
//
// Most types render fine with plain capitalisation, but `orr_plot` would show
// as "Orr_plot". One map, so a rename lands everywhere at once.
export const TYPE_LABELS: Record<string, string> = {
  apartment:  'Apartment',
  house:      'Individual House',
  villa:      'Villa',
  land:       'Land',
  orr_plot:   'Plot around ORR',
  commercial: 'Commercial',
}

export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type.replace(/_/g, ' ')
}
