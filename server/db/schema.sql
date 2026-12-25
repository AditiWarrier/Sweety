CREATE TABLE IF NOT EXISTS public.users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.glucose_readings (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reading_date DATE NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN (
    'morning_fasting', 'after_breakfast', 'after_lunch', 'after_dinner'
  )),
  glucose_value INTEGER NOT NULL CHECK (glucose_value BETWEEN 40 AND 600),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, reading_date, slot)
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL
  DEFAULT 'patient' CHECK (role IN ('patient', 'doctor'));

-- Composite keys enforce role membership even for direct database writes.
CREATE UNIQUE INDEX IF NOT EXISTS users_id_role ON public.users (id, role);

CREATE TABLE IF NOT EXISTS public.doctor_patients (
  doctor_id INTEGER NOT NULL,
  patient_id INTEGER NOT NULL,
  doctor_role TEXT GENERATED ALWAYS AS ('doctor'::text) STORED,
  patient_role TEXT GENERATED ALWAYS AS ('patient'::text) STORED,
  PRIMARY KEY (doctor_id, patient_id),
  CHECK (doctor_id <> patient_id),
  FOREIGN KEY (doctor_id, doctor_role) REFERENCES public.users(id, role) ON DELETE CASCADE,
  FOREIGN KEY (patient_id, patient_role) REFERENCES public.users(id, role) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS doctor_patients_patient ON public.doctor_patients (patient_id);

-- Version changes commit (or roll back) with the reading, including seed inserts.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS report_version UUID NOT NULL DEFAULT gen_random_uuid();

CREATE OR REPLACE FUNCTION public.rotate_report_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.users SET report_version = gen_random_uuid()
  WHERE id IN (OLD.user_id, NEW.user_id);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER reading_report_version
AFTER INSERT OR UPDATE OR DELETE ON public.glucose_readings
FOR EACH ROW EXECUTE FUNCTION public.rotate_report_version();

CREATE TABLE IF NOT EXISTS public.reminder_logs (
  patient_id INTEGER NOT NULL,
  patient_role TEXT GENERATED ALWAYS AS ('patient'::text) STORED,
  reminder_date DATE NOT NULL,
  recorded_readings SMALLINT NOT NULL CHECK (recorded_readings BETWEEN 0 AND 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (patient_id, reminder_date),
  FOREIGN KEY (patient_id, patient_role) REFERENCES public.users(id, role) ON DELETE CASCADE
);
