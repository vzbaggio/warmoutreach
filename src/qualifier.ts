import { UserProfile, WorkExperience, CompanyProfile } from './client';

export interface QualificationResult {
    isQualified: boolean;
    score: number; // 0 to 100
    reason: string[];
}

export class LeadQualifier {
    // Keywords that AUTOMATICALLY QUALIFY (C-Level, Founders, Strategic Leadership, Sales Management)
    private readonly QUALIFIED_TITLES = [
        // C-Level & Founders
        'ceo', 'chief executive officer', 'coo', 'chief operating officer',
        'cmo', 'chief marketing officer', 'cco', 'chief commercial officer',
        'cro', 'chief revenue officer', 'founder', 'co-founder', 'cofounder',
        'sócio', 'socio', 'proprietário', 'proprietario', 'dono', 'owner', 'partner',

        // Strategic Leadership (Sales focus, but generic Directors/VPs often have buying power)
        'diretor', 'director', 'vp', 'vice president', 'vice-presidente', 'vice presidente',
        'head', 'gerente geral', 'general manager',

        // Sales Management Specifics
        'sales manager', 'gerente de vendas', 'sales director', 'diretor de vendas',
        'commercial director', 'diretor comercial', 'head of sales', 'head de vendas',
        'business development manager', 'gerente de novos negócios', 'gerente de desenvolvimento de negócios'
    ];

    // Keywords that AUTOMATICALLY DISQUALIFY (Operational, Support, Entry-level)
    private readonly DISQUALIFIED_TITLES = [
        'analista', 'analyst', 'assistente', 'assistant',
        'estagiário', 'estagiario', 'intern', 'trainee',
        'estudante', 'student', 'atendente', 'suporte', 'support',
        'service desk', 'call center', 'back office', 'auxiliar',
        'tech lead', 'product owner', 'engenheiro', 'engineer', 'especialista', 'specialist',
        'arquitetura', 'architect', 'supervisor' // flagged as risky unless clearly commercial management
    ];

    private readonly DISQUALIFIED_ORG_TYPES = [
        'ong', 'ngo', 'associacao', 'associação', 'fundacao', 'fundação',
        'prefeitura', 'governo', 'government', 'public sector', 'setor publico'
    ];

    // Helper to parse company size
    private isCompanySizeQualified(company: CompanyProfile | null): boolean {
        if (!company) return false; // Safety fallback, though we might want to flag strictness

        // 1. Try exact count
        if (company.employee_count) {
            return company.employee_count >= 10 && company.employee_count <= 500;
        }

        // 2. Try size range string (common in LinkedIn data)
        // Ranges: "1-10", "11-50", "51-200", "201-500", "501-1000", "1001-5000", "5001-10000", "10000+"
        // Target: 10 to 500
        const sizeStr = company.size || '';

        // Acceptable ranges overlapping entirely or mostly with 10-500
        const validRanges = [
            '11-50',
            '51-200',
            '201-500'
        ];

        // "1-10" is tricky. Upper bound is 10. We want >= 10. So purely 1-10 is mostly excluded. 
        // But let's stick to the strict ranges for now. 

        if (validRanges.some(range => sizeStr.includes(range))) {
            return true;
        }

        // Handle edge case "Self-employed" or "1-10" if user wants to include small startups (User said 10 range start)
        // User said: "Range alvo: 10 a 500 funcionários"
        return false;
    }

    qualify(profile: UserProfile, company: CompanyProfile | null): QualificationResult {
        const reasons: string[] = [];
        let isQualified = false;

        // 1. Check current positions
        const currentPositions = profile.work_experience?.filter(job => job.current === true || !job.end) || [];

        if (currentPositions.length === 0) {
            return { isQualified: false, score: 0, reason: ['DESQUALIFICADO: Desempregado / Sem experiência atual detectada'] };
        }

        for (const job of currentPositions) {
            const title = job.position?.toLowerCase() || '';
            const companyName = job.company?.toLowerCase() || '';

            // Check Disqualifications
            const isDisqualifiedRole = this.DISQUALIFIED_TITLES.some(prohibited => title.includes(prohibited));
            const isDisqualifiedOrg = this.DISQUALIFIED_ORG_TYPES.some(org => companyName.includes(org));

            if (isDisqualifiedRole) {
                reasons.push(`Disqualified Role: ${job.position}`);
                continue;
            }

            if (isDisqualifiedOrg) {
                reasons.push(`Disqualified Org Type: ${job.company}`);
                continue;
            }

            // Check Qualifications (Role)
            const matchesQualifiedTitle = this.QUALIFIED_TITLES.some(required => title.includes(required));
            const isGenericManager = title.includes('manager') || title.includes('gerente');
            const isCommercialContext = title.includes('sales') || title.includes('vendas') || title.includes('business') || title.includes('comercial');
            const isRoleQualified = matchesQualifiedTitle || (isGenericManager && isCommercialContext);

            if (isRoleQualified) {
                // Check Company Size
                // If we have the company profile passed in, use it.
                // Note: The CompanyProfile passed to this method should theoretically match the company of this CURRENT job.
                // In the main loop, we'll likely fetch company for the *primary* current job.
                // If the candidate works at multiple places, this logic simplifies to checking the "primary" one we fetched.

                if (company) {
                    if (this.isCompanySizeQualified(company)) {
                        isQualified = true;
                        reasons.push(`Qualified Role: ${job.position}`);
                        reasons.push(`Qualified Company Size: ${company.size || company.employee_count}`);
                        break;
                    } else {
                        reasons.push(`Role match (${job.position}) using Company (${company.name}) but Size Disqualified: ${company.size || company.employee_count}`);
                    }
                } else {
                    // Fallback if company fetch failed or wasn't provided, but role is strong.
                    // User said: "Output SIM ou NÃO. Em dúvida, NÃO."
                    // So if we lack company data, we must DISQUALIFY or mark as manual review.
                    // Based on "Em dúvida, sempre opte por NÃO", we define strictly.
                    reasons.push(`Role match (${job.position}) but Company Data Missing -> Disqualified by doubt`);
                }
            }
        }

        if (!isQualified && reasons.length === 0) {
            reasons.push('No matching strategic/commercial role found');
        }

        return {
            isQualified,
            score: isQualified ? 100 : 0,
            reason: reasons
        };
    }
}
