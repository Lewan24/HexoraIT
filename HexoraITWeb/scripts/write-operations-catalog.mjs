// Generate documentation from the real definitions exported by the opt-in backend fixture test.
import fs from 'node:fs'
const fixtures = JSON.parse(fs.readFileSync(process.argv[2] ?? new URL('../../output/operations-fixtures.json', import.meta.url), 'utf8'))
const advancedCount = fixtures.filter(({ schema }) => schema.key !== 'BASIC').length
const lines = ['# Built-in operations template catalog', '',
  `Katalog obejmuje ${advancedCount} szablonów zaawansowanych i szablon BASIC. Dokument podstawowy służy do zapisu krótkiej notatki lub procedury. Szablony zaawansowane mają pola i zasady zatwierdzania zależne od rodzaju operacji. [Przewodnik użytkownika](user-guide.md#operacje-it-i-dokumentacja-pdf)`, '',
  'Pola zmian infrastruktury obejmują konfigurację przed i po zmianie, jej wpływ, weryfikację oraz plan wycofania. Formularze uruchomienia usługi i przeglądu gotowości uwzględniają zależności, monitoring i wsparcie. [NIST SP 800-128](https://csrc.nist.gov/pubs/sp/800/128/upd1/final), [Microsoft Learn – adresacja IP](https://learn.microsoft.com/en-us/azure/virtual-network/private-ip-addresses), [AWS Well-Architected – gotowość operacyjna](https://docs.aws.amazon.com/wellarchitected/latest/framework/ops05-bp04.html)', '',
  '| Key | English name | Polska nazwa | Lifecycle | Status |', '|---|---|---|---|---|']
for (const {schema} of fixtures) {
  const lifecycle = schema.kind === 'Record' || schema.key === 'D02' ? (schema.requiresApproval ? 'Document with approval' : 'Operational record') : 'Change workflow / organization policy'
  lines.push(`| ${schema.key} | ${schema.name.en} | ${schema.name.pl} | ${lifecycle} | Functional through shared engine |`)
}
lines.push('', 'Built-in publication is identified by key/content hash. Changed definitions append new immutable versions. Existing documents retain their exact version. Administrators customize by cloning to an organization-owned template, never by mutating a system version.', '')
fs.writeFileSync(new URL('../../docs/it-operations-catalog.md', import.meta.url), lines.join('\n'))
console.log(`Documented ${fixtures.length} actual template definitions.`)
