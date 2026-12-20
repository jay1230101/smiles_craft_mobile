export type CancelApptRequest = {
  id: number; // booking id
  reason: string; // free text, "Other" if empty
};

export type CancelApptResponse = {
  status: 'success' | 'error';
  message: string;
};
