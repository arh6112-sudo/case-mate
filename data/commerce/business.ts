/** Business details for the legal pages. null = the owner still has to supply it; the pages then say so. Never invent values. */
export const BUSINESS: Record<'legalName' | 'address' | 'representative' | 'email' | 'phone' | 'register' | 'vatId', string | null> = {
  legalName: null, address: null, representative: null, email: null, phone: null, register: null, vatId: null,
};
