# Built-in operations template catalog

Katalog obejmuje 88 szablonów zaawansowanych i szablon BASIC. Dokument podstawowy służy do zapisu krótkiej notatki lub procedury. Szablony zaawansowane mają pola i zasady zatwierdzania zależne od rodzaju operacji. [Przewodnik użytkownika](user-guide.md#operacje-it-i-dokumentacja-pdf)

Pola zmian infrastruktury obejmują konfigurację przed i po zmianie, jej wpływ, weryfikację oraz plan wycofania. Formularze uruchomienia usługi i przeglądu gotowości uwzględniają zależności, monitoring i wsparcie. [NIST SP 800-128](https://csrc.nist.gov/pubs/sp/800/128/upd1/final), [Microsoft Learn – adresacja IP](https://learn.microsoft.com/en-us/azure/virtual-network/private-ip-addresses), [AWS Well-Architected – gotowość operacyjna](https://docs.aws.amazon.com/wellarchitected/latest/framework/ops05-bp04.html)

| Key | English name | Polska nazwa | Lifecycle | Status |
|---|---|---|---|---|
| A01 | General IT Change Request | Ogólny wniosek o zmianę IT | Change workflow / organization policy | Functional through shared engine |
| A02 | Active Directory Group Policy Change | Zmiana zasad grupy Active Directory | Change workflow / organization policy | Functional through shared engine |
| A03 | Active Directory Domain or OU Configuration Change | Zmiana konfiguracji domeny lub OU Active Directory | Change workflow / organization policy | Functional through shared engine |
| A04 | DNS Record or Zone Change | Zmiana rekordu lub strefy DNS | Change workflow / organization policy | Functional through shared engine |
| A05 | DHCP Scope or Reservation Change | Zmiana zakresu lub rezerwacji DHCP | Change workflow / organization policy | Functional through shared engine |
| A06 | Firewall Rule Change | Zmiana reguł zapory | Change workflow / organization policy | Functional through shared engine |
| A07 | VLAN and Network Segmentation Change | Zmiana VLAN i segmentacji sieci | Change workflow / organization policy | Functional through shared engine |
| A08 | VPN Configuration Change | Zmiana konfiguracji VPN | Change workflow / organization policy | Functional through shared engine |
| A09 | Server Configuration Change | Zmiana konfiguracji serwera | Change workflow / organization policy | Functional through shared engine |
| A10 | Virtual Machine Creation or Modification | Utworzenie lub modyfikacja maszyny wirtualnej | Change workflow / organization policy | Functional through shared engine |
| A11 | Hypervisor Configuration Change | Zmiana konfiguracji hiperwizora | Change workflow / organization policy | Functional through shared engine |
| A12 | Storage Configuration Change | Zmiana konfiguracji pamięci masowej | Change workflow / organization policy | Functional through shared engine |
| A13 | Operating System Patching | Instalacja poprawek systemu operacyjnego | Change workflow / organization policy | Functional through shared engine |
| A14 | Software Installation, Upgrade or Removal | Instalacja, aktualizacja lub usunięcie oprogramowania | Change workflow / organization policy | Functional through shared engine |
| A15 | Certificate Renewal or Replacement | Odnowienie lub wymiana certyfikatu | Change workflow / organization policy | Functional through shared engine |
| A16 | Infrastructure Migration | Migracja infrastruktury | Change workflow / organization policy | Functional through shared engine |
| A17 | Monitoring and Alert Configuration Change | Zmiana konfiguracji monitorowania i alertów | Change workflow / organization policy | Functional through shared engine |
| A18 | Backup Configuration Change | Zmiana konfiguracji kopii zapasowej | Change workflow / organization policy | Functional through shared engine |
| A19 | Asset IP Address Change | Zmiana adresacji IP zasobu | Change workflow / organization policy | Functional through shared engine |
| A20 | New Service Go-Live | Uruchomienie nowej usługi | Change workflow / organization policy | Functional through shared engine |
| A21 | Application Release Deployment | Wdrożenie wydania aplikacji | Change workflow / organization policy | Functional through shared engine |
| A22 | Database Schema Migration | Migracja schematu bazy danych | Change workflow / organization policy | Functional through shared engine |
| A23 | Load Balancer or Reverse Proxy Change | Zmiana load balancera lub reverse proxy | Change workflow / organization policy | Functional through shared engine |
| A24 | Network Routing Change | Zmiana routingu sieciowego | Change workflow / organization policy | Functional through shared engine |
| A25 | Device Firmware Upgrade | Aktualizacja firmware urządzenia | Change workflow / organization policy | Functional through shared engine |
| A26 | Compute or Storage Capacity Expansion | Zwiększenie zasobów obliczeniowych lub pamięci masowej | Change workflow / organization policy | Functional through shared engine |
| A27 | Integration Endpoint Change | Zmiana punktu dostępowego integracji | Change workflow / organization policy | Functional through shared engine |
| A28 | Scheduled Job Change | Zmiana zadania harmonogramu | Change workflow / organization policy | Functional through shared engine |
| A29 | Central Log Collection Change | Zmiana centralnego zbierania logów | Change workflow / organization policy | Functional through shared engine |
| A30 | Cloud Resource Provisioning | Utworzenie zasobu chmurowego | Change workflow / organization policy | Functional through shared engine |
| B01 | User Account Provisioning | Utworzenie konta użytkownika | Change workflow / organization policy | Functional through shared engine |
| B02 | User Account Deprovisioning | Wyłączenie konta użytkownika | Change workflow / organization policy | Functional through shared engine |
| B03 | User Access Modification | Zmiana uprawnień użytkownika | Change workflow / organization policy | Functional through shared engine |
| B04 | AD Group Membership Modification | Zmiana członkostwa w grupie AD | Change workflow / organization policy | Functional through shared engine |
| B05 | Privileged Access Request | Wniosek o dostęp uprzywilejowany | Change workflow / organization policy | Functional through shared engine |
| B06 | Privileged Access Review | Przegląd dostępów uprzywilejowanych | Document with approval | Functional through shared engine |
| B07 | Service Account Creation or Modification | Utworzenie lub zmiana konta usługi | Change workflow / organization policy | Functional through shared engine |
| B08 | MFA Exception Request | Wniosek o wyjątek od MFA | Change workflow / organization policy | Functional through shared engine |
| B09 | Temporary Access Grant | Nadanie dostępu tymczasowego | Change workflow / organization policy | Functional through shared engine |
| B10 | Periodic Access Recertification | Okresowa recertyfikacja dostępów | Document with approval | Functional through shared engine |
| B11 | Credential Rotation Record | Zapis rotacji poświadczeń | Change workflow / organization policy | Functional through shared engine |
| B12 | Shared Access or Delegation Review | Przegląd dostępów współdzielonych i delegacji | Document with approval | Functional through shared engine |
| BASIC | Basic document | Dokument podstawowy | Operational record | Functional through shared engine |
| C01 | Security Risk Assessment | Ocena ryzyka bezpieczeństwa | Document with approval | Functional through shared engine |
| C02 | Vulnerability Assessment Record | Zapis oceny podatności | Operational record | Functional through shared engine |
| C03 | Vulnerability Remediation | Usunięcie podatności | Change workflow / organization policy | Functional through shared engine |
| C04 | Security Exception or Risk Acceptance | Wyjątek bezpieczeństwa lub akceptacja ryzyka | Document with approval | Functional through shared engine |
| C05 | Security Hardening Checklist | Lista kontrolna utwardzania zabezpieczeń | Operational record | Functional through shared engine |
| C06 | Security Policy Review | Przegląd polityki bezpieczeństwa | Document with approval | Functional through shared engine |
| C07 | Firewall Ruleset Review | Przegląd zestawu reguł zapory | Document with approval | Functional through shared engine |
| C08 | Security Event Investigation | Badanie zdarzenia bezpieczeństwa | Operational record | Functional through shared engine |
| C09 | Security Control Effectiveness Test | Test skuteczności zabezpieczenia | Operational record | Functional through shared engine |
| C10 | Security Finding and Corrective Action | Ustalenie bezpieczeństwa i działanie korygujące | Change workflow / organization policy | Functional through shared engine |
| C11 | External Supplier Security Review | Przegląd bezpieczeństwa dostawcy zewnętrznego | Document with approval | Functional through shared engine |
| C12 | Security Awareness or Training Evidence | Dowody świadomości bezpieczeństwa lub szkolenia | Operational record | Functional through shared engine |
| C13 | Incident Post-Mortem | Analiza po incydencie | Document with approval | Functional through shared engine |
| C14 | Security Baseline Review | Przegląd konfiguracji bazowej zabezpieczeń | Document with approval | Functional through shared engine |
| D01 | Backup Verification Record | Zapis weryfikacji kopii zapasowej | Operational record | Functional through shared engine |
| D02 | Backup Restore Test | Test odtworzenia kopii zapasowej | Operational record | Functional through shared engine |
| D03 | Disaster Recovery Exercise | Ćwiczenie odtwarzania po awarii | Document with approval | Functional through shared engine |
| D04 | Business Continuity Procedure Review | Przegląd procedury ciągłości działania | Document with approval | Functional through shared engine |
| D05 | Recovery Objectives Review (RPO/RTO) | Przegląd celów odtwarzania (RPO/RTO) | Document with approval | Functional through shared engine |
| D06 | Backup Failure Investigation | Badanie niepowodzenia kopii zapasowej | Operational record | Functional through shared engine |
| D07 | Restore Procedure Update | Aktualizacja procedury odtwarzania | Document with approval | Functional through shared engine |
| E01 | Scheduled Maintenance Record | Zapis planowej konserwacji | Operational record | Functional through shared engine |
| E02 | Maintenance Window | Okno serwisowe | Document with approval | Functional through shared engine |
| E03 | Routine Infrastructure Inspection | Rutynowa kontrola infrastruktury | Operational record | Functional through shared engine |
| E04 | Infrastructure Health Check | Kontrola stanu infrastruktury | Operational record | Functional through shared engine |
| E05 | Hardware Replacement | Wymiana sprzętu | Change workflow / organization policy | Functional through shared engine |
| E06 | Asset Decommissioning | Wycofanie zasobu | Change workflow / organization policy | Functional through shared engine |
| E07 | Service Decommissioning | Wycofanie usługi | Change workflow / organization policy | Functional through shared engine |
| E08 | Configuration Baseline Review | Przegląd konfiguracji bazowej | Document with approval | Functional through shared engine |
| E09 | Administrative Shift Handover | Przekazanie zmiany administracyjnej | Operational record | Functional through shared engine |
| E10 | Technical Procedure Review | Przegląd procedury technicznej | Document with approval | Functional through shared engine |
| E11 | External Vendor Maintenance Activity | Czynności serwisowe dostawcy zewnętrznego | Document with approval | Functional through shared engine |
| E12 | Controlled Service Restart | Kontrolowany restart usługi | Operational record | Functional through shared engine |
| E13 | Production Readiness Review | Przegląd gotowości do produkcji | Operational record | Functional through shared engine |
| E14 | Post-Deployment Verification | Weryfikacja powdrożeniowa | Operational record | Functional through shared engine |
| E15 | Capacity and Performance Review | Przegląd pojemności i wydajności | Operational record | Functional through shared engine |
| F01 | Internal IT Audit Checklist | Lista kontrolna wewnętrznego audytu IT | Operational record | Functional through shared engine |
| F02 | Compliance Control Review | Przegląd kontroli zgodności | Document with approval | Functional through shared engine |
| F03 | Policy Approval and Revision | Zatwierdzenie i zmiana polityki | Document with approval | Functional through shared engine |
| F04 | Audit Finding | Ustalenie audytowe | Operational record | Functional through shared engine |
| F05 | Corrective Action Plan | Plan działań korygujących | Document with approval | Functional through shared engine |
| F06 | Risk Treatment Plan | Plan postępowania z ryzykiem | Document with approval | Functional through shared engine |
| F07 | Evidence Collection Record | Zapis gromadzenia dowodów | Operational record | Functional through shared engine |
| F08 | Periodic Security Review | Okresowy przegląd bezpieczeństwa | Document with approval | Functional through shared engine |
| F09 | Management Review Record | Zapis przeglądu zarządzania | Document with approval | Functional through shared engine |
| F10 | Exception Register Entry | Wpis w rejestrze wyjątków | Document with approval | Functional through shared engine |

Built-in publication is identified by key/content hash. Changed definitions append new immutable versions. Existing documents retain their exact version. Administrators customize by cloning to an organization-owned template, never by mutating a system version.
