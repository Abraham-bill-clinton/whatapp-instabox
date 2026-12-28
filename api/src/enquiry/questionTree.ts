export type QuestionOption = {
  key: string;
  label: string;
  aliases?: string[];
  nextSubService?: string;
};

export type QuestionStep = {
  id: string;
  fieldKey: string;
  prompt: string;
  options?: QuestionOption[];
  skipWhen?: (answers: Record<string, string>) => boolean;
};

export type ServiceDefinition = {
  menuNumber: string;
  serviceName: string;
  immediateTemplateKey?: string;
  defaultSubService?: string;
  subServices: Record<string, QuestionStep[]>;
};

export const SERVICE_CATALOG: ServiceDefinition[] = [
  {
    menuNumber: '1',
    serviceName: 'Income Tax',
    defaultSubService: 'root',
    subServices: {
      root: [
        {
          id: 'it_type',
          fieldKey: 'assistance_type',
          prompt:
            'Which type of Income Tax assistance do you require?\n1. Individual Income Tax Return Filing\n2. Business Income Tax Return Filing\n3. Income Tax Notice Assistance\n\nPlease reply with 1, 2, or 3.',
          options: [
            {
              key: '1',
              label: 'Individual Income Tax Return Filing',
              aliases: ['individual', 'itr', 'personal'],
              nextSubService: 'individual',
            },
            {
              key: '2',
              label: 'Business Income Tax Return Filing',
              aliases: ['business', 'company', 'corporate'],
              nextSubService: 'business',
            },
            {
              key: '3',
              label: 'Income Tax Notice Assistance',
              aliases: ['notice'],
              nextSubService: 'notice',
            },
          ],
        },
      ],
      individual: [
        { id: 'it_ind_name', fieldKey: 'client_name', prompt: 'Please provide your full name.' },
        {
          id: 'it_ind_year',
          fieldKey: 'tax_year',
          prompt: 'Which financial / tax year is this return for?',
        },
        {
          id: 'it_ind_residence',
          fieldKey: 'tax_residence_country',
          prompt: 'What is your country of tax residence?',
        },
        {
          id: 'it_ind_return_type',
          fieldKey: 'return_type',
          prompt: 'Is this a New or Revised return?\n1. New\n2. Revised',
          options: [
            { key: '1', label: 'New', aliases: ['new', 'original', 'fresh'] },
            { key: '2', label: 'Revised', aliases: ['revised', 'revision'] },
          ],
        },
      ],
      business: [
        { id: 'it_biz_name', fieldKey: 'business_name', prompt: 'What is the business name?' },
        {
          id: 'it_biz_entity',
          fieldKey: 'entity_type_country',
          prompt: 'What is the entity type and country?',
        },
        {
          id: 'it_biz_year',
          fieldKey: 'tax_year',
          prompt: 'Which financial / tax year is this return for?',
        },
      ],
      notice: [
        {
          id: 'it_notice_type',
          fieldKey: 'notice_type',
          prompt: 'What type of Income Tax notice have you received?',
        },
        {
          id: 'it_notice_dates',
          fieldKey: 'notice_dates_deadline',
          prompt:
            'When did you receive the notice and what is the response deadline? (Please do not share sensitive tax IDs or passwords in chat.)',
        },
      ],
    },
  },
  {
    menuNumber: '2',
    serviceName: 'GST',
    defaultSubService: 'root',
    subServices: {
      root: [
        {
          id: 'gst_type',
          fieldKey: 'assistance_type',
          prompt:
            'Which GST assistance do you require?\n1. GST Return Filing\n2. GST Refund\n3. GST Notice Assistance\n\nPlease reply with 1, 2, or 3.',
          options: [
            {
              key: '1',
              label: 'GST Return Filing',
              aliases: ['return', 'filing'],
              nextSubService: 'return_filing',
            },
            { key: '2', label: 'GST Refund', aliases: ['refund'], nextSubService: 'refund' },
            {
              key: '3',
              label: 'GST Notice Assistance',
              aliases: ['notice'],
              nextSubService: 'notice',
            },
          ],
        },
      ],
      return_filing: [
        {
          id: 'gst_ret_biz',
          fieldKey: 'business_name_and_gstin',
          prompt:
            'Please share your business name (and GSTIN if handy; optional during initial chat).',
        },
        {
          id: 'gst_ret_periods',
          fieldKey: 'pending_returns_periods',
          prompt: 'Which GST returns and periods are pending or required?',
        },
      ],
      refund: [
        {
          id: 'gst_ref_cat',
          fieldKey: 'refund_category_amount',
          prompt: 'What is the GST refund category and approximate amount?',
        },
        {
          id: 'gst_ref_status',
          fieldKey: 'refund_application_status',
          prompt:
            'What is the application status, if already filed?\n1. Not filed\n2. Filed\n3. Pending\n4. Other',
          options: [
            { key: '1', label: 'Not filed', aliases: ['not filed', 'no'] },
            { key: '2', label: 'Filed', aliases: ['filed'] },
            { key: '3', label: 'Pending', aliases: ['pending'] },
            { key: '4', label: 'Other', aliases: ['other'] },
          ],
        },
      ],
      notice: [
        {
          id: 'gst_notice_type',
          fieldKey: 'notice_type',
          prompt: 'What type of GST notice have you received?',
        },
        {
          id: 'gst_notice_dates',
          fieldKey: 'notice_dates_deadline',
          prompt: 'When was the notice received and what is the response deadline?',
        },
      ],
    },
  },
  {
    menuNumber: '3',
    serviceName: 'Business Registration',
    defaultSubService: 'formation',
    subServices: {
      formation: [
        {
          id: 'br_type',
          fieldKey: 'formation_type',
          prompt:
            'Which type of formation do you require?\n1. Company Formation\n2. LLC Formation\n3. OPC Formation\n4. HUF Formation\n\nPlease reply with 1, 2, 3, or 4.',
          options: [
            { key: '1', label: 'Company Formation', aliases: ['company'] },
            { key: '2', label: 'LLC Formation', aliases: ['llc'] },
            { key: '3', label: 'OPC Formation', aliases: ['opc'] },
            { key: '4', label: 'HUF Formation', aliases: ['huf'] },
          ],
        },
        {
          id: 'br_name_nature',
          fieldKey: 'proposed_name_and_nature',
          prompt: 'What is the proposed business name and nature of business?',
        },
        {
          id: 'br_owners',
          fieldKey: 'owners_count',
          prompt: 'How many owners / members will there be?',
        },
        {
          id: 'br_location',
          fieldKey: 'city_and_state',
          prompt: 'Which city and state are you based in?',
        },
      ],
    },
  },
  {
    menuNumber: '4',
    serviceName: 'GST Registration',
    immediateTemplateKey: 'M09',
    subServices: {},
  },
  {
    menuNumber: '5',
    serviceName: 'US Company Registration',
    defaultSubService: 'standard',
    subServices: {
      standard: [
        {
          id: 'us_reg_state',
          fieldKey: 'us_state',
          prompt: 'In which US state would you like to register the company?',
        },
        {
          id: 'us_reg_entity',
          fieldKey: 'entity_preference',
          prompt: 'Which entity would you prefer?\n1. LLC\n2. C Corporation',
          options: [
            { key: '1', label: 'LLC', aliases: ['llc'] },
            { key: '2', label: 'C Corporation', aliases: ['c corp', 'c corporation', 'corp'] },
          ],
        },
        {
          id: 'us_reg_nature',
          fieldKey: 'proposed_name_and_nature',
          prompt: 'What is the proposed business name and nature of business?',
        },
        {
          id: 'us_reg_residency',
          fieldKey: 'owners_residency',
          prompt: 'Where are the owners currently residing (country / state)?',
        },
      ],
    },
  },
  {
    menuNumber: '6',
    serviceName: 'US Company Audit',
    defaultSubService: 'standard',
    subServices: {
      standard: [
        {
          id: 'us_aud_entity',
          fieldKey: 'entity_type',
          prompt: 'What is your business entity type?\n1. LLC\n2. C Corporation',
          options: [
            { key: '1', label: 'LLC', aliases: ['llc'] },
            { key: '2', label: 'C Corporation', aliases: ['c corp', 'c corporation', 'corp'] },
          ],
        },
        {
          id: 'us_aud_state',
          fieldKey: 'registered_state',
          prompt: 'In which US state is your company registered?',
        },
        {
          id: 'us_aud_turnover',
          fieldKey: 'annual_turnover',
          prompt: 'What is your approximate annual turnover (amount + currency)?',
        },
        {
          id: 'us_aud_purpose',
          fieldKey: 'audit_purpose',
          prompt:
            'What is the purpose of the audit?\n1. Statutory / Compliance\n2. Bank or Loan\n3. Investor\n4. Internal Management\n5. Other',
          options: [
            { key: '1', label: 'Statutory / Compliance', aliases: ['statutory', 'compliance'] },
            { key: '2', label: 'Bank or Loan', aliases: ['bank', 'loan'] },
            { key: '3', label: 'Investor', aliases: ['investor'] },
            { key: '4', label: 'Internal Management', aliases: ['internal'] },
            { key: '5', label: 'Other', aliases: ['other'] },
          ],
        },
      ],
    },
  },
  {
    menuNumber: '7',
    serviceName: 'US Tax Filing',
    defaultSubService: 'root',
    subServices: {
      root: [
        {
          id: 'us_tax_type',
          fieldKey: 'filing_type',
          prompt:
            'Which type of US tax filing do you require?\n1. Individual\n2. LLC\n3. Corporate',
          options: [
            { key: '1', label: 'Individual', aliases: ['individual', '1040'], nextSubService: 'individual' },
            { key: '2', label: 'LLC', aliases: ['llc'], nextSubService: 'business' },
            { key: '3', label: 'Corporate', aliases: ['corporate', 'c corp', '1120'], nextSubService: 'business' },
          ],
        },
      ],
      individual: [
        {
          id: 'us_tax_ind_res',
          fieldKey: 'us_residency_status',
          prompt:
            'Are you a US resident or non-resident?\n1. Resident\n2. Non-resident\n3. Unsure',
          options: [
            { key: '1', label: 'Resident', aliases: ['resident'] },
            { key: '2', label: 'Non-resident', aliases: ['non-resident', 'non resident', 'nra'] },
            { key: '3', label: 'Unsure', aliases: ['unsure', 'not sure'] },
          ],
        },
        {
          id: 'us_tax_ind_year',
          fieldKey: 'tax_year',
          prompt: 'Which tax year do you need to file?',
        },
      ],
      business: [
        {
          id: 'us_tax_biz_name',
          fieldKey: 'company_name_and_state',
          prompt: 'What is your company name and in which US state is it registered?',
        },
        {
          id: 'us_tax_biz_nature',
          fieldKey: 'business_nature',
          prompt: 'What is the nature of your business?',
        },
        {
          id: 'us_tax_biz_turnover',
          fieldKey: 'last_year_turnover',
          prompt: 'What was your business turnover last year (amount + currency)?',
        },
        {
          id: 'us_tax_biz_year',
          fieldKey: 'tax_year',
          prompt: 'Which tax year do you need to file?',
        },
      ],
    },
  },
  {
    menuNumber: '8',
    serviceName: 'Loan & Business Funding',
    defaultSubService: 'standard',
    subServices: {
      standard: [
        {
          id: 'loan_legal_form',
          fieldKey: 'legal_form',
          prompt:
            'What is the legal form of your business?\n1. Proprietorship\n2. LLP\n3. Company\n4. Partnership\n5. Other',
          options: [
            { key: '1', label: 'Proprietorship', aliases: ['proprietorship', 'sole'] },
            { key: '2', label: 'LLP', aliases: ['llp'] },
            { key: '3', label: 'Company', aliases: ['company', 'pvt', 'ltd'] },
            { key: '4', label: 'Partnership', aliases: ['partnership'] },
            { key: '5', label: 'Other', aliases: ['other'] },
          ],
        },
        {
          id: 'loan_turnover',
          fieldKey: 'annual_turnover',
          prompt: "What is your organisation's annual turnover (amount + currency)?",
        },
        {
          id: 'loan_gst',
          fieldKey: 'gst_registered',
          prompt: 'Is your business GST registered?\n1. Yes\n2. No',
          options: [
            { key: '1', label: 'Yes', aliases: ['yes', 'y'] },
            { key: '2', label: 'No', aliases: ['no', 'n'] },
          ],
        },
        {
          id: 'loan_records',
          fieldKey: 'records_availability',
          prompt:
            "Are the last two years' financial statements and GST records available?\n1. Both available\n2. Only financials\n3. Only GST records\n4. Neither available",
          options: [
            { key: '1', label: 'Both available', aliases: ['both'] },
            { key: '2', label: 'Only financials', aliases: ['financials'] },
            { key: '3', label: 'Only GST records', aliases: ['gst'] },
            { key: '4', label: 'Neither available', aliases: ['neither', 'none'] },
          ],
        },
        {
          id: 'loan_amount',
          fieldKey: 'loan_amount_required',
          prompt: 'What is the total loan amount required (amount + currency)?',
        },
        {
          id: 'loan_running',
          fieldKey: 'has_running_loans',
          prompt: 'Do you currently have any running loans?\n1. Yes\n2. No',
          options: [
            { key: '1', label: 'Yes', aliases: ['yes', 'y'] },
            { key: '2', label: 'No', aliases: ['no', 'n'] },
          ],
        },
        {
          id: 'loan_outstanding',
          fieldKey: 'outstanding_loan_amount',
          prompt: 'What is the approximate outstanding loan amount (amount + currency)?',
          skipWhen: (answers) => answers.has_running_loans !== 'Yes',
        },
      ],
    },
  },
  {
    menuNumber: '9',
    serviceName: 'Other Services',
    defaultSubService: 'standard',
    subServices: {
      standard: [
        {
          id: 'other_desc',
          fieldKey: 'service_requirement',
          prompt:
            'Please describe the exact service or assistance you require (you may also share your name or preferred contact email).',
        },
      ],
    },
  },
];

export function matchServiceFromMenu(input: string): ServiceDefinition | null {
  const cleaned = input.trim().toLowerCase().replace(/\.$/, '');
  if (!cleaned) return null;

  for (const svc of SERVICE_CATALOG) {
    if (cleaned === svc.menuNumber || cleaned === svc.serviceName.toLowerCase()) {
      return svc;
    }
  }
  // Fuzzy match if user typed the service name in a short phrase
  for (const svc of SERVICE_CATALOG) {
    if (cleaned.includes(svc.serviceName.toLowerCase())) {
      return svc;
    }
  }
  return null;
}

export function matchQuestionOption(step: QuestionStep, input: string): QuestionOption | null {
  if (!step.options || step.options.length === 0) return null;
  const cleaned = input.trim().toLowerCase();
  for (const opt of step.options) {
    if (cleaned === opt.key || cleaned === opt.label.toLowerCase()) {
      return opt;
    }
    if (opt.aliases?.some((a) => cleaned === a || cleaned.includes(a))) {
      return opt;
    }
  }
  return null;
}

export function getQuestionById(
  serviceName: string,
  subService: string | null,
  questionId: string | null,
): { service: ServiceDefinition; steps: QuestionStep[]; index: number; step: QuestionStep } | null {
  const service = SERVICE_CATALOG.find((s) => s.serviceName === serviceName);
  if (!service) return null;
  const branch = subService ?? service.defaultSubService ?? 'standard';
  const steps = service.subServices[branch] ?? [];
  const index = steps.findIndex((q) => q.id === questionId);
  if (index === -1 || !steps[index]) return null;
  return { service, steps, index, step: steps[index] };
}

export function findNextQuestion(
  steps: QuestionStep[],
  startIndex: number,
  answers: Record<string, string>,
): QuestionStep | null {
  for (let i = startIndex; i < steps.length; i++) {
    const step = steps[i];
    if (step && (!step.skipWhen || !step.skipWhen(answers))) {
      return step;
    }
  }
  return null;
}
