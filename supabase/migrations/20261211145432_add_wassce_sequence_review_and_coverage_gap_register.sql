-- Track source sequencing separately from WAEC approval; do not change student topic placements.
alter table public.wassce_topic_syllabus_mappings
  add column if not exists source_sequence text not null default '',
  add column if not exists sequence_status text not null default 'not_assessed'
    check (sequence_status in ('not_assessed','consistent','year_mismatch','term_mismatch','split_required','no_term_published','not_comparable')),
  add column if not exists proposed_sequence text not null default '';

create table if not exists public.wassce_syllabus_coverage_gaps (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.wassce_subjects(id) on delete cascade,
  reference_id uuid references public.wassce_syllabus_references(id) on delete set null,
  syllabus_unit text not null,
  page_reference text not null default '',
  source_sequence text not null default '',
  gap_description text not null,
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  gap_status text not null default 'open' check (gap_status in ('open','in_progress','addressed','not_applicable','needs_waec_confirmation')),
  recommended_action text not null default '',
  review_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(subject_id,syllabus_unit)
);

create index if not exists idx_wassce_topic_sequence_status on public.wassce_topic_syllabus_mappings(sequence_status);
create index if not exists idx_wassce_coverage_gaps_status on public.wassce_syllabus_coverage_gaps(gap_status,priority);
alter table public.wassce_syllabus_coverage_gaps enable row level security;
drop policy if exists "WASSCE developers manage syllabus coverage gaps" on public.wassce_syllabus_coverage_gaps;
create policy "WASSCE developers manage syllabus coverage gaps" on public.wassce_syllabus_coverage_gaps
 for all to authenticated using (public.is_platform_developer()) with check (public.is_platform_developer());
grant select,insert,update,delete on public.wassce_syllabus_coverage_gaps to authenticated;

with seq(subject_code,topic_code,source_sequence,sequence_status,proposed_sequence) as (values
('AGS','AGS-021','MBSSE SSS 1 Term 3','consistent','Retain year/term only for crop cultivation/harvesting; confirm soil content separately.'),
('AGS','AGS-022','Animal husbandry: MBSSE SSS 2 Term 1; animal anatomy/physiology: MBSSE SSS 3 Term 2','split_required','Split livestock husbandry/farm care from farm-animal anatomy and physiology.'),
('AGS','AGS-EXT-01','Agricultural ecology: MBSSE SSS 1 Term 2; mechanisation: MBSSE SSS 2 Term 2','split_required','Split soil fertility/crop improvement from agro-ecology and mechanisation; map each to source unit.'),
('AGS','AGS-EXT-02','Forestry: MBSSE SSS 3 Term 1; climate change/agriculture: MBSSE SSS 3 Term 3','split_required','Split sustainable farming/forestry from climate-change-and-agriculture learning outcomes.'),
('ARA','ARA-048','Arabic grammar foundation: MBSSE SSS 1 Term 1','term_mismatch','Proposed: restructure foundational Arabic grammar in SSS 1 Term 1; add script/reading outcomes as prerequisites.'),
('ARA','ARA-049','Arabic essay/composition: MBSSE SSS 1 Term 2','year_mismatch','Proposed: move composition foundations to SSS 1 Term 2; keep advanced grammar with its mapped unit.'),
('ARA','ARA-EXT-01','Arabic verb forms and grammar: MBSSE SSS 1 Term 1','year_mismatch','Proposed: move core verb-form and sentence-structure teaching to the SSS 1 grammar sequence.'),
('ARA','ARA-EXT-02','Pre-Islamic literature: MBSSE SSS 1 Term 3; Islamic literature: MBSSE SSS 2 Term 2; West African literature appears in the cycle','split_required','Split literary periods and prescribed texts; add translation outcomes only with an authoritative source reference.'),
('BUS','BUS-029','Nature of Management: MBSSE SSS 1 Term 1','term_mismatch','Proposed: separate management foundations from entrepreneurship; review SSS 1 Term 1.'),
('BUS','BUS-EXT-01','Functions of management: MBSSE SSS 1 sequence','year_mismatch','Proposed: re-map decision-making, organisation, delegation and directing into the SSS 1 management sequence.'),
('CHE','CHE-013','MBSSE SSS 1 Term 1','term_mismatch','Proposed: SSS 1 Term 1 after teacher review.'),
('CHE','CHE-014','MBSSE SSS 1 Term 1','year_mismatch','Proposed: integrate chemical bonding into SSS 1 Term 1 foundation chemistry; remove duplicated content if needed.'),
('ENG','ENG-001','MBSSE SSS 1 (numbered term not specified)','no_term_published','Keep year placement; assign term only after subject-teacher pacing review.'),
('ENG','ENG-002','MBSSE SSS 2 (numbered term not specified)','year_mismatch','Proposed: SSS 2; determine term after teacher review.'),
('ENG','ENG-003','MBSSE SSS 2 (numbered term not specified)','no_term_published','Keep year placement; term remains teacher-designed.'),
('ENG','ENG-004','MBSSE SSS 2 (numbered term not specified)','year_mismatch','Proposed: SSS 2; separate composition/argument from other writing skills.'),
('ENG','ENG-EXT-01','MBSSE SSS 2 (numbered term not specified)','year_mismatch','Proposed: SSS 2; map formal/informal letters and speech writing.'),
('ENG','ENG-EXT-02','Vocabulary: MBSSE SSS 1; speaking/listening: MBSSE SSS 3','split_required','Split vocabulary/idiom from oral English and speaking/listening.'),
('ENG','ENG-X085','Reading: MBSSE SSS 2; speaking/listening: MBSSE SSS 3','split_required','Split into separate reading/comprehension and speaking/listening topics.'),
('GEO','GEO-025','MBSSE SSS 3 Term 1','year_mismatch','Proposed: move map-reading/interpretation practical sequence to SSS 3 Term 1 after review.'),
('GEO','GEO-026','MBSSE economic/human geography: SSS 2 (term to confirm)','no_term_published','Keep SSS 2; split climate from population if required.'),
('GEO','GEO-EXT-01','MBSSE physical-geography strand: SSS 1','year_mismatch','Proposed: place foundational physical geography in SSS 1; the precise term for the weather/climate component needs review.'),
('GEO','GEO-EXT-02','MBSSE Geography of Africa/Sierra Leone and environment components; exact term not established','no_term_published','Retain only as provisional; split Africa/Sierra Leone geography from hazards/resource-management units.'),
('GEO','GEO-X087','MBSSE population/settlement: SSS 2 Term 1','year_mismatch','Proposed: move population distribution and settlement content to SSS 2 sequence.'),
('ICT','ICT-027','Data representation: MBSSE SSS 1 Term 1; word processing/desktop publishing: MBSSE SSS 1 Term 2','split_required','Split data representation from productivity software; preserve the applicable SSS 1 term for each strand.'),
('MTH','MTH-005','MBSSE SSS 1 Term 1','consistent','No year/term change proposed. Verify WAEC scope and unit completeness.'),
('MTH','MTH-006','MBSSE SSS 1 Term 2','consistent','No year/term change proposed.'),
('MTH','MTH-007','MBSSE SSS 2 Term 3','term_mismatch','Proposed: review SSS 2 Term 3 placement.'),
('MTH','MTH-X068','Indices/standard form: earlier SSS sequence; logarithms: MBSSE SSS 3 Term 1','split_required','Split indices/standard form from logarithms; place logarithms in the SSS 3 sequence after teacher review.'),
('MTH','MTH-X069','MBSSE SSS 1 Term 2','year_mismatch','Proposed: merge or split with MTH-006 in SSS 1 Term 2 after checking topic duplication.'),
('MTH','MTH-X071','MBSSE SSS 3 Term 1','consistent','No year/term change proposed.'),
('MTH','MTH-X086','MBSSE SSS 3 Term 1','term_mismatch','Proposed: move logical reasoning into SSS 3 Term 1; keep mathematical modelling as a separately evidenced strand.'),
('PCA','PCA-036','Introduction/accounting cycle: MBSSE SSS 1 Term 1','term_mismatch','Proposed: move accounting foundations into SSS 1 Term 1 after teacher review.'),
('PCA','PCA-037','Ledger/balance/errors: MBSSE SSS 1 Term 2; financial statements also appear in later-year units','split_required','Split trial balance/errors from financial statements; map each to the correct year/term.'),
('PCA','PCA-EXT-01','Introduction to cost accounting/elements of cost: MBSSE SSS 1 Term 3; labour/standard costing later in the cycle','split_required','Split basic cost elements from advanced materials/labour/overhead costing.'),
('PCA','PCA-X079','Control accounts: MBSSE SSS 2 Term 1','year_mismatch','Proposed: move control-account topic into SSS 2 sequence; bank reconciliation needs separate source evidence.')
)
update public.wassce_topic_syllabus_mappings m
set source_sequence=d.source_sequence,sequence_status=d.sequence_status,proposed_sequence=d.proposed_sequence,updated_at=now()
from seq d join public.wassce_subjects s on s.subject_code=d.subject_code
join public.wassce_topics t on t.subject_id=s.id and t.topic_code=d.topic_code
where m.topic_id=t.id;

with gaps(subject_code,syllabus_unit,page_reference,source_sequence,gap_description,priority,gap_status,recommended_action) as (values
('AGS','Agricultural ecology','Printed pp. 2 and 4 (PDF pp. 3 and 5)','SSS 1 Term 2','Agro-ecology principles and local agricultural habitats lack a distinct topic.','high','open','Add ecosystem, agro-ecology principles and a school-garden field activity.'),
('AGS','Agricultural economics and marketing systems','Printed p. 5 (PDF p. 6)','SSS 3 Term 2','Agricultural marketing channels, careers and agricultural economics are not explicit.','medium','open','Add farm-gate pricing, value chains, local markets, storage and marketing.'),
('AGS','Agricultural mechanisation','Printed pp. 2 and 5 (PDF pp. 3 and 6)','SSS 2 Term 2','Mechanisation, farm tools/machinery and their benefits are not represented by a clear topic.','medium','open','Add farm tools, equipment, mechanisation safety and suitability for smallholder farms.'),
('AGS','Climate change and agriculture','Printed p. 5 (PDF p. 6)','SSS 3 Term 3','Climate change impacts and agricultural adaptation in Sierra Leone are not represented as a dedicated unit.','high','open','Add climate risks, rainfall variability, soil/water management and adaptation projects.'),
('AGS','Food processing systems','Printed pp. 2 and 5 (PDF pp. 3 and 6)','SSS 2 Term 3','Food processing types, methods and systems are not covered in a distinct topic.','medium','open','Add preservation, processing methods, value addition and food-safety practicals.'),
('AGS','Forestry and sustainable forest management','Printed p. 4 (PDF p. 5)','SSS 3 Term 1','Forestry and sustainable forest management are not explicit in the current four Agriculture topics.','medium','open','Add forestry, deforestation and sustainable resource-management case studies.'),
('AGS','Introduction to Agricultural Science and branches','Printed pp. 1 and 4 (PDF pp. 2 and 5)','SSS 1 Term 1','No standalone topic currently introduces agricultural science, its branches and main purpose.','high','open','Add a foundational unit with Sierra Leone crop/livestock examples and a branch-of-agriculture concept map.'),
('AGS','Major agricultural systems','Printed p. 4 (PDF p. 5)','SSS 1 Term 1','Subsistence and commercial agricultural systems are not explicitly covered by a dedicated topic.','high','open','Add subsistence/commercial systems, farming types and comparison activities.'),
('AGS','Post-harvest challenges and handling','Printed pp. 2 and 4 (PDF pp. 3 and 5)','SSS 2 Term 1','Post-harvest losses, handling and storage are not separated as a learning unit.','high','open','Add causes of post-harvest loss, handling, preservation and Sierra Leone supply-chain cases.'),
('ARA','Advanced grammar and composition progression','Printed pp. 3–5 (PDF pp. 4–6)','MBSSE SSS 1 Term 1 and Term 2','The current four broad topic titles do not expose the full grammar progression, essay genres and letter-writing outcomes.','high','open','Split grammar, essay/letter writing and translation; sequence each against source evidence.'),
('ARA','Prescribed Arabic literature and texts','Printed pp. 3–6 (PDF pp. 4–7)','MBSSE SSS 1–3 literature sequence','The current Arabic topic list does not identify prescribed poetry/prose periods or the works specified in the MBSSE source.','high','open','Create a text register by period/author and link guided reading, vocabulary and response activities.'),
('BIO','Photosynthesis, respiration and biological energy processes','MBSSE Biology syllabus; detailed topic/page map required','SSS cycle','The current topic titles do not explicitly identify photosynthesis and respiration as dedicated, assessable units.','high','open','Check detailed Biology content; add explicit photosynthesis/respiration units and practical investigations where required.'),
('BIO','Practical biology, microscopy and investigation skills','MBSSE Biology syllabus; detailed topic/page map required','Across SSS cycle','Current topic register does not explicitly show microscopy, observation, recording, biological drawing and practical investigation competencies.','high','open','Add a practical-skills strand and attach worksheets, specimen/diagram tasks and assessment rubrics.'),
('BIO','Variation, evolution and natural selection','MBSSE Biology syllabus; detailed topic/page map required','SSS cycle','The existing genetics/ecology title does not show whether variation and evolution outcomes are adequately covered.','medium','open','Audit the full Biology document and separate inheritance from variation/evolution if present.'),
('BUS','Business law and legal environment','Printed p. 2 (PDF p. 3)','MBSSE SSS 2 strand','Contracts, agency and negotiable instruments appear in the MBSSE Business Management Studies sequence but are not explicit in current Business Management topic titles.','high','open','Add business law, contracts, agency and negotiable-instrument units, with local legal references reviewed by a teacher.'),
('BUS','Globalisation and economic integration','Printed p. 2 (PDF p. 3)','MBSSE SSS 3 strand','Globalisation and economic integration are not explicit in the current topic titles.','medium','open','Add regional trade, ECOWAS, integration, global value chains and business implications.'),
('BUS','Management information systems','Printed p. 2 (PDF p. 3)','MBSSE management sequence','Management information systems are not clearly shown as a separate topic in the current list.','medium','open','Add business information systems, decision support, data and management reporting.'),
('CHE','Chemical reactions and equations','MBSSE Chemistry syllabus; detailed section page to confirm','Across SSS cycle','Chemical equations are briefly referenced under bonding but are not represented as a broad reaction-types and balancing unit.','high','open','Add balancing, reaction types, ionic equations and conservation of mass with worked practical examples.'),
('CHE','Matter and separation techniques','Printed p. 2 (PDF p. 3); detailed section pages to confirm','MBSSE Chemistry foundation sequence','The current catalogue has no distinct topic for matter, mixtures and separation/purification methods.','high','open','Create a foundations unit covering states of matter, mixtures, filtration, distillation, crystallisation and chromatography, subject-teacher review required.'),
('CHE','Rates, equilibrium and electrochemistry depth','MBSSE Chemistry syllabus; detailed section pages to confirm','Across SSS cycle','The current combined acids/rates/redox topic may not provide separate depth for rate factors, equilibrium and electrochemical cells.','high','open','Split the combined topic into independent rate, equilibrium and electrochemistry units after full syllabus extraction.'),
('CRS','Christian Religious Studies-specific scope','MBSSE Religious and Moral Education syllabus; WAEC source required','Integrated multi-faith reference only','MBSSE RME combines Christianity, Islam and ATR; it cannot prove the separate WAEC CRS scope.','high','needs_waec_confirmation','Obtain the WAEC CRS syllabus and identify Bible-text sections, prescribed units and assessment requirements.'),
('GEO','Aerial photography and satellite-image interpretation','MBSSE Geography syllabus; detailed unit pages to confirm','Map skills strand','The current Maps and Fieldwork topic does not explicitly name aerial photography or satellite-image interpretation.','medium','open','Add vertical/oblique photographs, image interpretation keys and GIS/satellite examples.'),
('GEO','Geography of Africa','Printed p. 3 (PDF p. 4)','MBSSE core component','Africa geography is an explicit MBSSE component but not a distinct current topic.','high','open','Add African regional geography, climate, population, resources and development units.'),
('GEO','Geography of Sierra Leone','Printed p. 3 (PDF p. 4)','MBSSE core component','Sierra Leone geography is an explicit MBSSE component but is not clearly identifiable in the current five topic titles.','high','open','Add Sierra Leone districts/regions, landforms, resources, settlement and economic geography case studies.'),
('GOV','Government-specific WAEC content','MBSSE Politics and Governance syllabus; WAEC source required','Related reference only','Politics and Governance is a related curriculum document, not a direct match for WAEC Government.','high','needs_waec_confirmation','Obtain the WAEC Government syllabus and crosswalk institutions, constitutions, political systems and international relations.'),
('HIS','Africa and wider world history coverage','MBSSE Sierra Leone History syllabus; WAEC source required','MBSSE source is national-history focused','The available MBSSE reference is specifically Sierra Leone History and cannot establish full WAEC History coverage of wider Africa and world history.','high','needs_waec_confirmation','Obtain the current WAEC History syllabus before treating this gap as a confirmed WAEC requirement.'),
('HOM','Home Management syllabus source','No direct MBSSE SSS Home Management syllabus identified in reviewed catalogue','No direct MBSSE match located','The reviewed MBSSE SSS catalogue did not expose a direct Home Management syllabus title, so the existing four topics have no authenticated MBSSE reference yet.','high','needs_waec_confirmation','Locate the current WAEC Home Management syllabus and any authoritative Sierra Leone home-economics curriculum before expanding topics.'),
('ICT','Data representation and number bases','Printed p. 1 (PDF p. 2)','MBSSE SSS 1 Term 1','The current ICT topic does not provide a separately assessable data-representation strand.','high','open','Add data types, binary/decimal/hexadecimal conversion and storage-unit exercises.'),
('ICT','Digital culture, internet and computer crime','Printed p. 1 (PDF p. 2)','MBSSE SSS 3 strand','Internet, computer crime and the impact of ICT on daily life need an explicit topic and safe-use assignments.','high','open','Add digital citizenship, cyber safety, privacy, cybercrime awareness and responsible use.'),
('ICT','Information systems and information quality','Printed p. 1 (PDF p. 2)','MBSSE SSS 2 strand','Information-system types and attributes of good information are not explicitly shown in a dedicated topic.','medium','open','Add information systems, data processing, information quality and case-based exercises.'),
('ICT','Word processing and desktop publishing','Printed p. 1 (PDF p. 2)','MBSSE SSS 1 Term 2','Productivity software is bundled into a broader computer-systems topic instead of being a demonstrable practical skills module.','medium','open','Add document creation, formatting, business documents and desktop-publishing projects.'),
('IRS','Islamic Studies-specific scope','MBSSE Religious and Moral Education syllabus; WAEC source required','Integrated multi-faith reference only','MBSSE RME combines multiple faith traditions and cannot prove the separate WAEC Islamic Studies scope.','high','needs_waec_confirmation','Obtain the WAEC Islamic Studies syllabus and map Qur’an, Hadith, jurisprudence, history and assessment requirements.'),
('LIT','Prescribed novel, drama and poetry text register','Printed pp. 1–3 (PDF pp. 2–4)','MBSSE literature syllabus','Current topic titles do not identify the novels, plays, poems and author works to be studied.','high','open','Add a syllabus-year text register and study guides only after confirming the current WAEC prescribed texts.'),
('PCA','Non-trading organisations and company accounts','Printed p. 2 (PDF p. 3)','MBSSE SSS 2/3 sequence','Non-profit organisations and company accounts are not explicit in the current topic list.','medium','open','Add non-trading accounts and company accounts only where they are present in the applicable WAEC specification.'),
('PCA','Standard costing and cost statements','Printed pp. 1–2 (PDF pp. 2–3)','MBSSE SSS 3 costing sequence','Standard costing and cost statements need an explicit topic-level audit; the existing cost-volume-profit topic does not demonstrate these units.','high','open','Add standard costing, variance basics and cost-statement preparation where confirmed against WAEC.'),
('PCA','Subsidiary books and control accounts','Printed p. 2 (PDF p. 3)','MBSSE SSS 1 and SSS 2 sequence','The current Cost Accounting topic titles do not clearly identify subsidiary books, source documents and control-account foundations as a progressive sequence.','high','open','Add subsidiary books, books of original entry and control-account practice as separate units.'),
('TDR','Technical Drawing syllabus source','No direct MBSSE SSS Technical Drawing syllabus identified in reviewed catalogue','No direct MBSSE match located','No direct Technical Drawing syllabus was identified in the reviewed MBSSE SSS catalogue; do not infer equivalence from Engineering Science or another technical subject.','high','needs_waec_confirmation','Locate the current WAEC Technical Drawing syllabus and applicable technical/applied curriculum references.'),
('VIA','Visual Arts syllabus source','No direct MBSSE SSS Visual Arts syllabus identified in reviewed catalogue','No direct MBSSE match located','No direct Visual Arts syllabus was identified in the reviewed MBSSE SSS catalogue; do not infer equivalence from dance, drama, music or literature subjects.','high','needs_waec_confirmation','Locate the current WAEC Visual Arts syllabus and authoritative arts curriculum reference.')
)
insert into public.wassce_syllabus_coverage_gaps(subject_id,reference_id,syllabus_unit,page_reference,source_sequence,gap_description,priority,gap_status,recommended_action)
select s.id,r.id,g.syllabus_unit,g.page_reference,g.source_sequence,g.gap_description,g.priority,g.gap_status,g.recommended_action
from gaps g join public.wassce_subjects s on s.subject_code=g.subject_code
left join public.wassce_syllabus_references r on r.subject_id=s.id
on conflict(subject_id,syllabus_unit) do update set
 reference_id=excluded.reference_id,page_reference=excluded.page_reference,source_sequence=excluded.source_sequence,
 gap_description=excluded.gap_description,priority=excluded.priority,gap_status=excluded.gap_status,
 recommended_action=excluded.recommended_action,updated_at=now();
