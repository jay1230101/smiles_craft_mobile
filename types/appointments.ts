export type BackendEvent = {
  start: string;
  end: string;
  id: number | string;
  dob: string | null;
  phone: string | null;
  name: string;
  family: string;
  doctor: string;
  visit_date: string;
  resourceId: number;
  patientId: number;
  extendedProps: {
    procedure: string | null;
    isBookingWhatsappSent: boolean;
    isAppointmentWhatsappSent: boolean;
    // WhatsApp delivery status strings from Meta: 'sent' | 'delivered' | 'read'
    // | 'failed' (or null until the first status callback). bookingApptStatus is
    // the booking/confirmation message sent at booking time; whatsappApptStatus
    // is the automatic day-before reminder. Same fields the web calendar reads.
    bookingApptStatus?: string | null;
    whatsappApptStatus?: string | null;
    isAppointmentConfirmed: boolean;
    isAppointmentCancelled: boolean;
    cancelledBy?: string | null; // "clinic" or "patient"
    mainId: number;
    // Patient's medical history (stored in the `allergy` column server-side).
    // /getAllEvents and the socket appointment events already carry it as
    // `medical_history`; shown in red under the patient name on the popover
    // and clinical-history screens.
    medical_history?: string | null;
    // Specialty-driven field visibility, derived server-side from the
    // appointment doctor's specialty config (get_encounters in views.py). The
    // Orders screen uses show_tooth_number to decide whether to show the
    // dental tooth/status fields — a physiotherapist, say, has it false.
    // Same flags the web's OrdersModal reads.
    show_tooth_number?: boolean;
    show_esthetic_field?: boolean;
    // Doctor's specialty id: the Orders screen lists only its procedures.
    specialty?: string | null;
    room?: string | null;
    color?: string | null;
    // Branch name, added on the phone in "All Branches" view only.
    branch?: string;
    // True when the backend hid this appointment from the user (another
    // clinician's patient): no name, no details, no actions but "Book another".
    masked?: boolean;
  };
  location_id?: number | null;
};

export type GetAllEventsResponse = {
  status: 'success' | 'error';
  data: BackendEvent[];
  message?: string;
};

// POST /encounter is multi-purpose: it handles new bookings, edits/reschedules,
// and deletes. For the mobile Edit / Reschedule flow we send `eventId` (the
// existing encounter_id) so the backend takes the UPDATE path.
export type UpdateAppointmentRequest = {
  eventId: string | number;
  name: string;
  family: string;
  dob: string;          // YYYY-MM-DD
  phone: string;
  date: string;         // YYYY-MM-DD
  start_iso: string;    // ISO datetime
  end_iso: string;      // ISO datetime
  proc: string;
  resourceId: number;   // doctor_id
  doctor_name: string;
  booking_reminder: boolean;
  room?: string | null;
  color?: string | null;
};

export type UpdateAppointmentResponse = {
  status: 'success' | 'unavailable' | 'error';
  message: string;
};

// POST /encounter doubles as delete when given { eventToDelete: <bookingId> }.
// The web modal sends `data.eventId` (the mainId) as the value. Mobile follows
// the same shape so the backend takes its existing delete branch.
export type DeleteAppointmentRequest = {
  eventToDelete: number | string;
};

export type DeleteAppointmentResponse = {
  status: 'deleted' | 'error';
  message: string;
};

// /encounter takes the SAME payload shape for create vs update. The
// difference is `eventId`: a fresh UUID = new booking (backend takes the
// "first time encounter" branch since no row matches), an existing
// encounter_id = update. We MUST send a fresh UUID on create — sending
// none means the backend matches the first row with NULL encounter_id
// and silently overwrites it.
export type CreateAppointmentRequest = {
  eventId: string;
  name: string;
  family: string;
  dob: string;          // YYYY-MM-DD
  phone: string;
  date: string;         // YYYY-MM-DD
  start_iso: string;    // ISO datetime
  end_iso: string;      // ISO datetime
  proc: string;
  resourceId: number;   // doctor_id
  doctor_name: string;
  booking_reminder: boolean;
  room?: string; // only for specialties that use rooms
  color?: string;
  allow_outside_week?: boolean; // book even outside the doctor's week
};

export type CreateAppointmentResponse = {
  status: 'success' | 'unavailable' | 'outside_week' | 'error';
  message: string;
};
