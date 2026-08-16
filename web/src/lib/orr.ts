/**
 * Superseded — "Plots around ORR" is now a real property type (`orr_plot`),
 * chosen by the agent at listing time rather than inferred from an area list.
 * See supabase/migrations/add_orr_plot_property_type.sql.
 *
 * The area list is kept because it's still useful reference for the AI
 * assistant and for anyone auditing which localities the corridor covers.
 * Nothing imports orrOrClause() any more.
 */
export const ORR_AREAS = [
  'Shankarpally', 'Kollur', 'Osman Nagar', 'Gopanpally', 'Tellapur',
  'Nallagandla', 'Gachibowli', 'Kokapet', 'Narsingi', 'Manchirevula',
  'Patancheru', 'Bachupally', 'Nizampet', 'Kompally', 'Medchal',
  'Shamirpet', 'Dundigal',
  'Ghatkesar', 'Pocharam', 'Uppal', 'Peerzadiguda', 'Bibinagar',
  'Adibatla', 'Pedda Amberpet', 'Tukkuguda', 'Shamshabad', 'Kongara Kalan',
  'Mansanpally', 'Maheshwaram',
]
