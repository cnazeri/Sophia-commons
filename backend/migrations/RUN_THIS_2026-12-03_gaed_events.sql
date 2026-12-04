-- GAÄD events from https://www.gaed.de/veranstaltungen.html, read 2026-12-03 (owner asked to add them).
-- Run once in the Supabase SQL editor. Safe to run twice: each event is skipped if its source_event_id exists.
-- source_event_id uses the same scheme as automation/events_from_pages.py, so the Monday job will not add them again.
-- Owner account: the confirmed admin, the same rule the importers use (no email address in this file).

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  '23. Frühjahrstagung der Regionalgruppe Nord: Die zwölf Sinne, Teil II', 'Save the Date. Für Ärzt:innen, Studierende, Pharmazeut:innen, Psychotherapeut:innen und Priester. 5. bis 6. Februar 2027 in Hamburg.', 'conference', '2027-02-05T15:00:00+00:00', '2027-02-06T16:15:00+00:00', false, false,
  'Hamburg', 'Hamburg', 'Germany', 'https://www.gaed.de/node/47446', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:861ac00659756ecf', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:861ac00659756ecf');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  'Einführungsseminar: Medizin menschlicher machen', 'Einführung in die Anthroposophische Medizin für Ärzt:innen, Medizinstudierende, Pharmazeut:innen und weitere Heilberufe. 24. bis 27. Februar 2027 in Filderstadt.', 'study_group', '2027-02-24T14:00:00+00:00', '2027-02-27T12:00:00+00:00', false, false,
  'Filderstadt', 'Filderstadt', 'Germany', 'https://www.gaed.de/aam/cal/efs?theme_key=gaed', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:e7dab5cf98031887', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:e7dab5cf98031887');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  'Vertiefungskurs Anthroposophische Arzneimittel 2027: Die Leber verstehen, Arzneimittel neu entdecken', 'Kursreihe Anthroposophische Arzneimittel. Für Ärzt:innen, Apotheker:innen, Medizin- und Pharmaziestudierende und pharmazeutisch Tätige. 26. bis 28. Februar 2027 in Schwäbisch Gmünd.', 'workshop', '2027-02-26T15:00:00+00:00', '2027-02-28T11:30:00+00:00', false, false,
  'Schwäbisch Gmünd', 'Schwäbisch Gmünd', 'Germany', 'https://www.gaed.de/Vertiefungskurs2027', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:d2c1269b942e0b3e', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:d2c1269b942e0b3e');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  'Methodische Arbeit der Regionalgruppe Ost', 'Thema: "Erlebnisse der Menschenseele im Schlafe und nach dem Tode in der geistigen Welt". Für Medizinstudierende, Ärzt:innen, Therapeut:innen, Heilpädagog:innen und Pädagog:innen. 17. bis 21. März 2027 in Dresden.', 'study_group', '2027-03-17T17:00:00+00:00', '2027-03-21T11:30:00+00:00', false, false,
  'Dresden', 'Dresden', 'Germany', 'https://www.gaed.de/MethodischeArbeit2027', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:3f52c03b345d4e87', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:3f52c03b345d4e87');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  'Ostertagung 2027: Die Lunge', 'Save the Date. Therapiemöglichkeiten bei Lungenerkrankungen aus Sicht der Anthroposophischen Medizin. Für Ärzt:innen, Ärzt:innen in Weiterbildung, Medizinstudierende, Pharmazeut:innen, Pflegende, Therapeut:innen und Heileurythmist:innen. 9. bis 11. April 2027 in Kassel.', 'conference', '2027-04-09T09:00:00+00:00', '2027-04-11T10:30:00+00:00', false, false,
  'Kassel', 'Kassel', 'Germany', 'https://www.gaed.de/node/47485', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:135c499be49465fc', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:135c499be49465fc');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  '63. Tagung des Anthroposophisch-dermatologischen Arbeitskreises', 'Präsenzveranstaltung. Für Ärzt:innen, Assistenzärzt:innen, Medizinstudierende, Pharmazeut:innen und Interessierte. 6. bis 9. Mai 2027 in Freiburg.', 'conference', '2027-05-06T15:00:00+00:00', '2027-05-09T10:00:00+00:00', false, false,
  'Freiburg', 'Freiburg', 'Germany', 'https://www.gaed.de/derma2027', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:00704c6cf963b7ef', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:00704c6cf963b7ef');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  'Mit Haltung in der Klinik: Seminar für Berufseinsteiger:innen', 'Klar, ruhig und verbunden im Berufsalltag. Für Ärzt:innen in Weiterbildung. 16. bis 20. Juni 2027. Ort laut Veranstaltungsseite.', 'workshop', '2027-06-16T14:00:00+00:00', '2027-06-20T11:00:00+00:00', false, false,
  null, null, 'Germany', 'https://www.gaed.de/aam/cal/berufseinstiegsseminar?theme_key=gaed', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:f8482b6438f0c08c', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:f8482b6438f0c08c');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  'Herbsttagung 2027: Bindegewebe und Faszien', 'Save the Date. Für Ärzt:innen, Ärzt:innen in Weiterbildung, Medizinstudierende, Pharmazeut:innen, Pflegende, Therapeut:innen und Heileurythmist:innen. 19. bis 21. November 2027 in Kassel.', 'conference', '2027-11-19T13:00:00+00:00', '2027-11-21T11:00:00+00:00', false, false,
  'Kassel', 'Kassel', 'Germany', 'https://www.gaed.de/node/47486', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:2247a183e9fb1574', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:2247a183e9fb1574');

insert into public.events (user_id, title, description, event_type, start_date, end_date, is_all_day, is_online,
  location_name, city, country, ticket_url, organizer_name, is_free, status, needs_review, source_event_id,
  directory_entry_id, timezone, lang)
select (select id from auth.users where raw_app_meta_data->>'role' = 'admin' and email_confirmed_at is not null order by created_at limit 1),
  '24. Frühjahrstagung der Regionalgruppe Nord: Die zwölf Sinne, Teil III', 'Save the Date. Für Ärzt:innen, Studierende, Pharmazeut:innen, Psychotherapeut:innen und Priester. 4. bis 5. Februar 2028 in Hamburg.', 'conference', '2028-02-04T15:00:00+00:00', '2028-02-05T16:15:00+00:00', false, false,
  'Hamburg', 'Hamburg', 'Germany', 'https://www.gaed.de/node/47447', 'GAÄD (Gesellschaft Anthroposophischer Ärztinnen und Ärzte in Deutschland)', false,
  'upcoming', false, 'page:www.gaed.de:4f589a802fd1c421', '6f6b944b-f2c7-4de7-9c54-1e0db7d5296b', 'Europe/Berlin', null
where not exists (select 1 from public.events where source_event_id = 'page:www.gaed.de:4f589a802fd1c421');

-- Check: select title, start_date, city from public.events where source_event_id like 'page:www.gaed.de:%' order by start_date;
