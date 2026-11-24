import type { SampleDocument } from '../core/types';

export const SAMPLE_DOCUMENTS: SampleDocument[] = [
  {
    id: 'nda', kind: 'nda', title: 'Mutual Non-Disclosure Agreement', subtitle: 'Confidentiality · Reciprocal disclosure',
    text: `MUTUAL NON-DISCLOSURE AGREEMENT

Effective March 14, 2026, Alderfield Labs LLC and Harborlight Systems Inc. agree to evaluate a potential integration.

01 / Permitted purpose
Each party may disclose confidential information solely to evaluate the proposed integration. Recipients shall limit access to personnel who need the information and owe equivalent duties of confidentiality.

02 / Residual knowledge
Either party may use ideas, know-how and techniques retained in the unaided memory of its personnel for any purpose, without restriction or compensation.

03 / Term and return
Confidentiality obligations expire after two years, including obligations relating to trade secrets. On request, the recipient shall return or destroy copies within thirty days.

04 / Notice
Send notices to Mira Calder at mira.calder@example.com, 820 Larkspur Lane, Portland, OR 97205. A breach carries liquidated damages of $75,000.`,
    sensitiveValues: ['March 14, 2026','Alderfield Labs LLC','Harborlight Systems Inc.','Mira Calder','mira.calder@example.com','820 Larkspur Lane, Portland, OR 97205','$75,000'],
  },
  {
    id: 'msa', kind: 'msa', title: 'Enterprise Services Agreement', subtitle: 'Enterprise SaaS · Procurement',
    text: `MASTER SERVICES AGREEMENT

Effective 2026-05-01, Northline Analytics LLC will provide hosted reporting services to Copperleaf Retail Inc.

01 / Subscription and renewal
The initial subscription fee is USD 120,000 per year. The agreement automatically renews for successive annual terms unless the customer gives written notice at least ninety days before expiration. Supplier may increase fees at renewal without advance notice.

02 / Intellectual property
Customer hereby assigns all intellectual property rights in its feedback, modifications and derivative works to supplier, including developments created independently of the services.

03 / Indemnity
Customer shall indemnify and hold harmless supplier against all claims arising from use of the services, including claims caused by supplier's negligence.

04 / Billing instructions
Billing contact: Rowan Vale, +1 (202) 555-0148. Reference EIN 84-7654321 and account number 983401726540.`,
    sensitiveValues: ['2026-05-01','Northline Analytics LLC','Copperleaf Retail Inc.','USD 120,000','Rowan Vale','+1 (202) 555-0148','84-7654321','983401726540'],
  },
  {
    id: 'lease', kind: 'lease', title: 'Commercial Office Lease', subtitle: 'Real estate · Tenant review',
    text: `COMMERCIAL OFFICE LEASE

Landlord: Cairnview Estates LLC
Tenant: Belltower Design Ltd.
Premises: 460 Wren Street, Madison, WI 53703
Commencement: September 1, 2026

01 / Rent and expenses
Tenant shall pay base rent of $4,850.00 monthly. Landlord may pass through all capital improvements, management fees and operating expenses without cap or audit rights.

02 / Renewal and holdover
This lease automatically renews for five years unless tenant gives written notice six months before expiration. Holdover rent increases to twice the prior rate.

03 / Guarantee
The undersigned personally guarantees all obligations under this lease, including future amendments made without the guarantor's consent.

04 / Remittance
Guarantor: Elena Voss. Remit deposit to IBAN GB82 WEST 1234 5698 7654 32.`,
    sensitiveValues: ['Cairnview Estates LLC','Belltower Design Ltd.','460 Wren Street, Madison, WI 53703','September 1, 2026','$4,850.00','Elena Voss','GB82 WEST 1234 5698 7654 32'],
  },
  {
    id: 'eob', kind: 'eob', title: 'Explanation of Benefits', subtitle: 'Medical billing · Claim reconciliation',
    text: `EXPLANATION OF BENEFITS

Patient: Iris Mercer
Member ID: VFQ-904187
Claim number: CLM-284610
Service date: 06/18/2026
Provider: Larkhaven Imaging LLC

01 / Claim reconciliation
The provider billed $1,420.00 for diagnostic imaging. The negotiated allowed amount is $880.00. Insurance paid $680.00. The member responsibility shown is $200.00.

02 / Additional charge
An out-of-network facility fee of $165.00 was added after processing. The statement does not identify the billing code or explain why this fee is payable by the member.

03 / Appeal
You may appeal the benefit determination in writing within thirty days. Include the claim number and request an itemized statement. This explanation is not a bill.

Contact: iris.mercer@example.org. Subscriber SSN: 000-45-6789.`,
    sensitiveValues: ['Iris Mercer','VFQ-904187','CLM-284610','06/18/2026','Larkhaven Imaging LLC','$1,420.00','$880.00','$680.00','$200.00','$165.00','iris.mercer@example.org','000-45-6789'],
  },
];
