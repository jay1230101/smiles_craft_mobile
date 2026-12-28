export const endpoints = {
  auth: {
    login: '/login',
    logout: '/logout',
    forgotPassword: '/pass-token',
  },
  access: {
    // Per-role page permissions for the logged-in user's clinic, as a
    // { page_key: 0|1 } map (doctor restrictions already applied server-side).
    // Mirrors the web's ProtectedRoute, which checks the same Access table.
    authorizedPages: '/getAuthorizedPages',
  },
  calendar: {
    list: '/getAllEvents',
    schedule: '/getClinicSchedule',
  },
  clinic: {
    // For a non-systemadmin user this returns { clinicName, currency,
    // clinic_id } for their own clinic — the same call the web's billing
    // context uses to title receipts.
    info: '/getClinics',
  },
  locations: {
    // The branches the logged-in user may work in, for the branch switcher:
    // { status, data: [{ id, name }], default_id }. A single-branch clinic
    // returns one entry; the switcher UI stays hidden in that case.
    mine: '/my-locations',
  },
  appointments: {
    cancel: '/cancel-appointment',
    encounter: '/encounter',
  },
  doctors: {
    list: '/clinic_doctors',
    mapped: '/getc_mapped',
  },
  specialties: {
    // Merged specialty flags for the logged-in user's clinic. We read
    // `show_trainer` to flip "Patient" wording to "Client" (and "Clinician"
    // to "Trainer") for non-clinical specialties, exactly as the web booking
    // dialog does. 404s when no specialty is set (treated as clinical).
    flags: '/getSpecialties',
  },
  patients: {
    list: '/registeredPatients',
    search: '/search-patient',
    // /register-patient doubles as the edit route (pass registrationId); the
    // backend has no separate update endpoint. See api/patients.ts.
    register: '/register-patient',
    delete: '/delete_patient',
  },
  genders: {
    list: '/getGender',
  },
  chats: {
    // Inbound patient WhatsApp messages (read-only). Returns the last 30 days
    // grouped into threads by patient phone. Live updates arrive on the
    // `displayPatientWhatsApp` socket event.
    list: '/getChats',
    // Raw OGG/Opus bytes of one inbound voice note (token-protected). Built
    // into an absolute URL and downloaded WITH the auth header before playback.
    audio: (chatId: number | string) => `/chat_audio/${chatId}`,
  },
  documents: {
    // Patient files (X-rays + documents). upload: multipart (file, patientId,
    // fileSize). list: POST { patient_id } -> array with presigned URLs.
    upload: '/upload_documents',
    list: '/view_docs',
    // delete is PENDING a backend addition (no route exists yet) — see the
    // backend note. The mobile delete UI calls this once it ships.
    delete: '/delete_document',
  },
  bills: {
    pending: '/getPendingBills',
    current: '/getCurrentBills',
    detail: (patientId: number | string) => `/bill/${patientId}`,
    history: (patientId: number | string) => `/patient/${patientId}/billing`,
    // Payment recording goes through orders.submit (/treatment-plan) with
    // empty inProcessStatus + procedures arrays so only the payment block
    // on the backend runs — same primitive the web uses today.
  },
  reports: {
    list: '/getReports',
    data: '/reports',
    periods: '/getPeriods',
  },
  orders: {
    init: '/init-procedure-screen',
    pending: '/getPendingProcedures',
    submit: '/treatment-plan',
    visits: '/getVisitsHistory',
  },
  // Esthetic products (?kind=retail for product sale) and physio packages.
  esthetics: '/get_esthetics',
  physio: {
    packages: '/physio-packages',
    use: '/physio-package-use',
    undo: '/physio-package-undo',
  },
  generalInfo: {
    questions: '/flags',
    answers: '/general-info',
    save: '/save-general-info',
  },
  reminders: {
    templates: '/getActiveTemplates',
    store: '/store_reminders',
  },
  push: {
    // POST { token, platform: 'ios'|'android', deviceId? } → { status: 'success' }
    // Ships the current device's Expo push token to the backend so it can
    // reach us via /--/api/v2/push/send whenever an appointment changes.
    register: '/register-device-token',
    // POST { token } → { status: 'success' }
    // Cleans up on logout / permission revocation so we don't keep receiving
    // pushes for a session we've left.
    unregister: '/unregister-device-token',
  },
} as const;
