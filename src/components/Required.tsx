/**
 * The mark of a required field, the same everywhere on the site (decision of 26/12/2026): a « * » that tells
 * « Obligatoire » when pointed at. An optional field has no mark at all, never « (facultatif) ».
 */
export function Required() {
  return <abbr className="required-mark" title="Obligatoire" aria-label="obligatoire">*</abbr>;
}
