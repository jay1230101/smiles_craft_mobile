export type Doctor = {
  id: number;
  name: string;
  family: string;
};

// /getc_mapped returns the doctors the clinic owner has mapped to clinic
// rooms in Admin. The web calendar uses THIS list (not /clinic_doctors)
// for both the resource columns and the booking modal's doctor field.
export type MappedDoctor = {
  id: number;
  name: string;
  rooms: string[]; // rooms of the selected branch
};

export type GetMappedDoctorsResponse = {
  status: 'success' | 'error';
  data?: { clinic: string | number; doctor_id: number; doctor_name: string; rooms?: string[] }[];
};

// Show the clinician name EXACTLY as entered on the web "Add Clinic User"
// form (i.e. as stored in the user table). The "Dr" honorific is optional
// there — some clinicians (e.g. physiotherapists) aren't doctors — so we
// never force one on. This mirrors the web app and formatDoctorName in
// lib/appointments; a name already stored as "Dr Rami Hamdan" is shown as-is.
export function doctorDisplayName(doctor: Doctor): string {
  const full = `${(doctor.name ?? '').trim()} ${(doctor.family ?? '').trim()}`.trim();
  return full || 'Doctor';
}

export function mappedDoctorDisplayName(doctor: MappedDoctor): string {
  return (doctor.name ?? '').trim() || 'Doctor';
}
