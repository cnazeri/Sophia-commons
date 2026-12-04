-- Anthroposophic medical associations for the directory (owner, 2026-12-03: "Add all the medical associations
-- to the Sophia Commons directory as individual pages"). 27 associations: IVAA national members with a working
-- website, plus nursing, pharmacy, hospital, midwifery and naturopathy bodies, SPAN and AnthroMedWatch.
-- Every website was opened and checked on 2026-12-03. Addresses are only ones shown on the official site.
-- Each gets its own page (/listing/<slug>; the slug trigger makes it). Category medicine, so they show on
-- /find-a-doctor under Associations. Run once in the Supabase SQL editor. Safe to run twice: a row is skipped
-- when a listing with the same name or website already exists.

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Asociación de Médicos Antroposóficos de Argentina (AMAA)', 'Argentine association of physicians and other health professionals who study or practice anthroposophic medicine, with regional groups across the country.', 'medicine', 'https://amaa.com.ar/', 'Buenos Aires', 'Argentina', 'Buenos Aires', 'CABA', 'Ramallo 2606, PB, Núñez, CABA', array['anthroposophic medicine','professional association','physicians','argentina']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Asociación de Médicos Antroposóficos de Argentina (AMAA)') or website_url ilike '%amaa.com.ar%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Gesellschaft für Anthroposophische Medizin in Österreich (GAMÖ)', 'Austrian society for anthroposophic medicine and a member of IVAA. Its website includes a directory of physicians and therapists.', 'medicine', 'https://www.anthromed.at/', 'Vienna', 'Austria', 'Vienna', null, 'Tilgnerstrasse 3, 1040 Wien', array['anthroposophic medicine','professional association','physicians','directory','austria']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Gesellschaft für Anthroposophische Medizin in Österreich (GAMÖ)') or website_url ilike '%anthromed.at%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Belgische Vereniging van Antroposofisch georiënteerde Artsen / Association Belge des Médecins d''orientation Anthroposophique (BVAA / ABMA)', 'Belgian association of physicians who practice anthroposophic medicine as an extension of conventional medicine, mostly in general practice.', 'medicine', 'https://www.antroposofischegeneeskunde.be/nl/welkom/', 'Ghent', 'Belgium', 'Ghent', null, 'Kempstraat 95, 9000 Gent', array['anthroposophic medicine','professional association','physicians','belgium']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Belgische Vereniging van Antroposofisch georiënteerde Artsen / Association Belge des Médecins d''orientation Anthroposophique (BVAA / ABMA)') or website_url ilike '%antroposofischegeneeskunde.be%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Associação Brasileira de Medicina Antroposófica (ABMA)', 'Brazilian national association of physicians who base their clinical practice on anthroposophic medicine, founded in 1982 and organized through regional chapters.', 'medicine', 'https://abmanacional.com.br/', null, 'Brazil', null, null, null, array['anthroposophic medicine','professional association','physicians','brazil']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Associação Brasileira de Medicina Antroposófica (ABMA)') or website_url ilike '%abmanacional.com.br%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Asociación para el Desarrollo de la Medicina Antroposófica en Colombia (ADMAC)', 'Colombian association working to develop anthroposophic medicine, offering postgraduate training and public events.', 'medicine', 'https://www.admac.com.co/', null, 'Colombia', null, null, null, array['anthroposophic medicine','professional association','training','colombia']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Asociación para el Desarrollo de la Medicina Antroposófica en Colombia (ADMAC)') or website_url ilike '%admac.com.co%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Společnost antroposofických lékařů a farmaceutů (SALF)', 'Czech society of anthroposophic physicians and pharmacists that links experienced practitioners with colleagues new to anthroposophic medicine.', 'medicine', 'https://www.salf.cz/', null, 'Czech Republic', null, null, null, array['anthroposophic medicine','professional association','physicians','pharmacy','czech republic']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Společnost antroposofických lékařů a farmaceutů (SALF)') or website_url ilike '%salf.cz%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Suomen Antroposofisen lääketieteen lääkäriyhdistys (SALLY ry)', 'Finnish association of physicians working with anthroposophic medicine. Its website covers the method, therapies, medicines and research.', 'medicine', 'https://www.antroposofinenlaaketiede.fi/', 'Helsinki', 'Finland', 'Helsinki', null, 'Korppaanmäentie 16 A 6, 00300 Helsinki', array['anthroposophic medicine','professional association','physicians','finland']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Suomen Antroposofisen lääketieteen lääkäriyhdistys (SALLY ry)') or website_url ilike '%antroposofinenlaaketiede.fi%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Association Française pour l''Enseignement et le Développement de la Médecine Anthroposophique (AFEDMA)', 'French non-profit association, and IVAA member, that teaches and promotes anthroposophic medicine through training courses for physicians and other health professionals.', 'medicine', 'https://afedma.fr/', 'Mulhouse', 'France', 'Mulhouse', null, 'BP 62102, 68059 Mulhouse Cedex 2', array['anthroposophic medicine','professional association','training','physicians','france']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Association Française pour l''Enseignement et le Développement de la Médecine Anthroposophique (AFEDMA)') or website_url ilike '%afedma.fr%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Association pour la Recherche et l''Enseignement en Médecine Anthroposophique (AREMA)', 'French association founded in 1997 that brings together health professionals practicing anthroposophic medicine and offers training, practice meetings and research activities.', 'medicine', 'https://www.arema-anthropomed.com/', null, 'France', null, null, null, array['anthroposophic medicine','professional association','training','france']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Association pour la Recherche et l''Enseignement en Médecine Anthroposophique (AREMA)') or website_url ilike '%arema-anthropomed.com%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'A Magyarországi Antropozófus Gyógyító Művészetért Egyesület (AntroMedicArt)', 'Hungarian association for anthroposophic healing that runs anthroposophic medicine training for physicians, pharmacists, therapists and other health workers.', 'medicine', 'https://www.antromedicart.hu/', 'Pilisszentkereszt', 'Hungary', 'Pilisszentkereszt', null, 'Kossuth Lajos utca 46, 2098 Pilisszentkereszt', array['anthroposophic medicine','professional association','training','hungary']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('A Magyarországi Antropozófus Gyógyító Művészetért Egyesület (AntroMedicArt)') or website_url ilike '%antromedicart.hu%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Anthroposophic Medical Society - India Chapter (AMS India)', 'Indian organization that promotes anthroposophic medicine in healthcare and education in India, listed as an IVAA member.', 'medicine', 'https://amsindiachapter.com/', null, 'India', null, null, null, array['anthroposophic medicine','professional association','india']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Anthroposophic Medical Society - India Chapter (AMS India)') or website_url ilike '%amsindiachapter.com%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Società Italiana di Medicina Antroposofica (SIMA)', 'Italian medical-scientific society of anthroposophic physicians working across specialties throughout Italy. It keeps a directory of physicians and centers.', 'medicine', 'https://www.medicinaantroposofica.it/', 'Milan', 'Italy', 'Milan', 'Lombardy', 'Via Privata Vasto 4, 20121 Milano', array['anthroposophic medicine','professional association','physicians','directory','italy']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Società Italiana di Medicina Antroposofica (SIMA)') or website_url ilike '%medicinaantroposofica.it%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Japan Physician''s Association of Anthroposophic Medicine (JPAAM)', 'Japanese general incorporated association of physicians practicing anthroposophic medicine, which has run a physician certification program in Japan since 2019.', 'medicine', 'https://j-paam.org/', 'Yokohama', 'Japan', 'Yokohama', 'Kanagawa', '13-3 Sumiregaoka, Tsuzuki-ku, Yokohama 224-0013 (c/o Sumiregaoka Hidamari Clinic)', array['anthroposophic medicine','professional association','physicians','japan']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Japan Physician''s Association of Anthroposophic Medicine (JPAAM)') or website_url ilike '%j-paam.org%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Norske Legers Forening for Antroposofisk Medisin (NLFAM)', 'Norwegian physicians'' association for anthroposophic medicine, founded in 1982 by a group of Norwegian doctors to support anthroposophic work in research and practice.', 'medicine', 'https://www.nlfam.no/', null, 'Norway', null, null, null, array['anthroposophic medicine','professional association','physicians','norway']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Norske Legers Forening for Antroposofisk Medisin (NLFAM)') or website_url ilike '%nlfam.no%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Asociación de Medicina Antroposófica del Perú (AMAP)', 'Peruvian association for anthroposophic medicine that keeps a directory of practitioners and centers.', 'medicine', 'https://amap.pe/', 'Lima', 'Peru', 'Lima', null, 'Jr. Francisco de Zela 2672, Lince, Lima 15073', array['anthroposophic medicine','professional association','directory','peru']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Asociación de Medicina Antroposófica del Perú (AMAP)') or website_url ilike '%amap.pe%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Anthroposophic Medical Association of Russia (AMA)', 'Russian anthroposophic medical association that organizes training cycles and an annual national conference on anthroposophic medicine.', 'medicine', 'https://antromed.ru/', 'Saint Petersburg', 'Russia', 'Saint Petersburg', null, 'Italyanskaya 10/5, Saint Petersburg 190000', array['anthroposophic medicine','professional association','training','russia']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Anthroposophic Medical Association of Russia (AMA)') or website_url ilike '%antromed.ru%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Taiwan Anthroposophic Medicine & Health Care Platform (TAMHCP)', 'Taiwanese nonprofit association that provides professional training and an exchange platform for anthroposophic health care professionals. It is a member of IVAA and ICANA.', 'medicine', 'https://tamhcp.org/', null, 'Taiwan', null, null, null, array['anthroposophic medicine','professional association','training','taiwan']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Taiwan Anthroposophic Medicine & Health Care Platform (TAMHCP)') or website_url ilike '%tamhcp.org%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Gesellschaft für Anthroposophische Pharmazie in Deutschland e.V. (GAPiD)', 'German society of pharmacists and pharmacy technicians working in anthroposophic pharmacy, offering continuing education and a network of anthroposophically oriented pharmacies.', 'medicine', 'https://www.gapid.de/', null, 'Germany', null, null, null, array['anthroposophic medicine','professional association','pharmacy','training','germany']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Gesellschaft für Anthroposophische Pharmazie in Deutschland e.V. (GAPiD)') or website_url ilike '%gapid.de%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Verband Anthroposophischer Kliniken e.V.', 'Association of anthroposophic hospitals that presents member clinics in Germany, Switzerland and Italy.', 'medicine', 'https://www.anthro-kliniken.de/', 'Herdecke', 'Germany', 'Herdecke', 'North Rhine-Westphalia', 'Gerhard-Kienle-Weg 4, 58313 Herdecke (c/o Gemeinschaftskrankenhaus Herdecke)', array['anthroposophic medicine','professional association','directory','germany']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Verband Anthroposophischer Kliniken e.V.') or website_url ilike '%anthro-kliniken.de%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Verein für Anthroposophische Hebammenkunde e.V. (VfAH)', 'German association of midwives who work anthroposophically in pregnancy, birth and postpartum care, offering further training for its members.', 'medicine', 'https://vfah.org/', 'Esslingen', 'Germany', 'Esslingen', 'Baden-Württemberg', 'Postfach 20 02 04, 73713 Esslingen', array['anthroposophic medicine','professional association','training','germany']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Verein für Anthroposophische Hebammenkunde e.V. (VfAH)') or website_url ilike '%vfah.org%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Verein Anthroposophische Pflege in der Schweiz (APiS)', 'Swiss association for the development of anthroposophic nursing and a member of ICANA.', 'medicine', 'https://www.apis-saes.ch/', 'Arlesheim', 'Switzerland', 'Arlesheim', 'Basel-Landschaft', 'Pfeffingerweg 1, 4144 Arlesheim (c/o Klinik Arlesheim)', array['anthroposophic medicine','professional association','nursing','switzerland']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Verein Anthroposophische Pflege in der Schweiz (APiS)') or website_url ilike '%apis-saes.ch%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Verband für Anthroposophisch Erweiterte Pharmazie in der Schweiz (VAEPS)', 'Swiss non-profit association of anthroposophic pharmacy, founded in 2005, working on continuing education, research and recognition of anthroposophic pharmacy.', 'medicine', 'https://vaeps.ch/', 'Dornach', 'Switzerland', 'Dornach', 'Solothurn', 'Quidumweg 18, 4143 Dornach', array['anthroposophic medicine','professional association','pharmacy','training','switzerland']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Verband für Anthroposophisch Erweiterte Pharmazie in der Schweiz (VAEPS)') or website_url ilike '%vaeps.ch%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Sjuksköterskeförbundet för Antroposofisk Läkekonst (SAL)', 'Swedish association for nurses and nursing students interested in anthroposophic medicine, founded in 1984 and a section of the Swedish Society of Nursing since 2010.', 'medicine', 'https://www.forbundetsal.nu/', null, 'Sweden', null, null, null, array['anthroposophic medicine','professional association','nursing','sweden']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Sjuksköterskeförbundet för Antroposofisk Läkekonst (SAL)') or website_url ilike '%forbundetsal.nu%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Asociación Española de Enfermería Antroposófica (AEEA)', 'Spanish association of anthroposophic nursing that offers training, resources and a nurse directory. It is a member of ICANA.', 'medicine', 'https://enfermeriaantroposofica.org/', null, 'Spain', null, null, null, array['anthroposophic medicine','professional association','nursing','directory','spain']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Asociación Española de Enfermería Antroposófica (AEEA)') or website_url ilike '%enfermeriaantroposofica.org%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'V&VN Antroposofische Zorg', 'Anthroposophic care section of the Dutch nurses'' association V&VN, focused on quality and professional interests in anthroposophic nursing.', 'medicine', 'https://www.venvn.nl/afdelingen/antroposofische-zorg', null, 'Netherlands', null, null, null, array['anthroposophic medicine','professional association','nursing','netherlands']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('V&VN Antroposofische Zorg') or website_url ilike '%www.venvn.nl/afdelingen/antroposofische-zorg%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'Society for Physicians of Anthroposophic Naturopathy (SPAN)', 'US non-profit founded in 2012 for naturopathic physicians in the US and Canada working with anthroposophic methods, offering further education and board certification.', 'medicine', 'https://span.wildapricot.org/', 'El Sobrante', 'USA', 'El Sobrante', 'California', '4450 San Pablo Dam Rd, Suite 3, El Sobrante, CA 94803', array['anthroposophic medicine','professional association','naturopathy','training','usa']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('Society for Physicians of Anthroposophic Naturopathy (SPAN)') or website_url ilike '%span.wildapricot.org%');

insert into public.directory_entries (organization_name, description, category, website_url, location, country, city, region, address, tags, is_verified, status, badges)
select 'AnthroMedWatch', 'Provider directory and outcome reporting system for anthroposophic therapies, administered by the Physicians'' Association for Anthroposophic Medicine (PAAM).', 'medicine', 'https://amw.mistletoe.website/', null, 'USA', null, null, null, array['anthroposophic medicine','directory','mistletoe therapy','usa']::text[], false, 'approved', '{}'
where not exists (select 1 from public.directory_entries where lower(organization_name) = lower('AnthroMedWatch') or website_url ilike '%amw.mistletoe.website%');

-- Check: select organization_name, slug, country from public.directory_entries where category = 'medicine' and created_at > now() - interval '1 hour' order by country;
