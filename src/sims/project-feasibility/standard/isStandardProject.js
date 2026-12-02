// The standard CBM carries `general` and `products_and_services`.
// The original CBM does not. That is the whole check.
export function isStandardProject(project) {
  const cbm = project?.cbm
  return Boolean(cbm?.general && Array.isArray(cbm?.products_and_services))
}
