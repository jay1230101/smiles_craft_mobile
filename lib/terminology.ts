// Central Patient/Client wording for the whole app. Non-clinical specialties
// (show_trainer === true, e.g. "performance & wellness") address the people
// they book as "Clients" seen by "Trainers"; clinical specialties keep
// "Patients" seen by "Clinicians". This mirrors the web app, which swaps the
// same two words off `GET /getSpecialties`'s `show_trainer` flag
// (BookingAppointmentDialog: `isTrainer ? "Client" : "Patient"`).
export type Terminology = {
  isTrainer: boolean;
  Noun: string; // "Patient" | "Client"
  noun: string; // "patient" | "client"
  Nouns: string; // "Patients" | "Clients"
  nouns: string; // "patients" | "clients"
  Pro: string; // "Clinician" | "Trainer"
  pro: string; // "clinician" | "trainer"
};

export const CLINICAL_TERMS: Terminology = {
  isTrainer: false,
  Noun: 'Patient',
  noun: 'patient',
  Nouns: 'Patients',
  nouns: 'patients',
  Pro: 'Clinician',
  pro: 'clinician',
};

export const TRAINER_TERMS: Terminology = {
  isTrainer: true,
  Noun: 'Client',
  noun: 'client',
  Nouns: 'Clients',
  nouns: 'clients',
  Pro: 'Trainer',
  pro: 'trainer',
};

export function makeTerminology(isTrainer: boolean): Terminology {
  return isTrainer ? TRAINER_TERMS : CLINICAL_TERMS;
}
