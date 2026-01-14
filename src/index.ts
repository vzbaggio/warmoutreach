import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { UnipileClient, CompanyProfile } from './client';
import { LeadQualifier } from './qualifier';

// Helper: Wait function
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
    // 1. Setup
    const UNIPILE_BASE_URL = process.env.UNIPILE_BASE_URL || 'https://api1.unipile.com:13111';
    const UNIPILE_ACCESS_TOKEN = process.env.UNIPILE_ACCESS_TOKEN;
    const UNIPILE_ACCOUNT_ID = process.env.UNIPILE_ACCOUNT_ID;
    const LINKEDIN_POST_ID = process.argv[2] || process.env.LINKEDIN_POST_ID;

    if (!UNIPILE_ACCESS_TOKEN || !UNIPILE_ACCOUNT_ID || !LINKEDIN_POST_ID) {
        console.error('Missing required configuration (UNIPILE_ACCESS_TOKEN, ACCOUNT_ID, POST_ID).');
        process.exit(1);
    }

    const client = new UnipileClient({
        baseUrl: UNIPILE_BASE_URL,
        accessToken: UNIPILE_ACCESS_TOKEN,
        accountId: UNIPILE_ACCOUNT_ID
    });

    const qualifier = new LeadQualifier();
    const results: any[] = [];

    try {
        // 1. Get Post Details First
        console.log(`[1/3] Fetching post details: ${LINKEDIN_POST_ID}...`);
        let post: any;
        try {
            post = await client.getPost(LINKEDIN_POST_ID);
            console.log(`   Post found! Title/Text: ${post.text.substring(0, 50)}...`);
            console.log(`   Comment Counter: ${post.comment_counter}`);
            console.log(`   Social ID: ${post.social_id}`);
        } catch (e) {
            console.error('   Failed to fetch post details directly. Proceeding with raw ID check might fail if ID is wrong.');
        }

        // Use social_id if available, otherwise fallback to input
        const targetPostId = post ? post.social_id : LINKEDIN_POST_ID;

        console.log(`[2/3] Fetching comments for post: ${targetPostId}...`);
        const commentsResponse = await client.getAllPostComments(targetPostId);
        console.log('DEBUG: API Response:', JSON.stringify(commentsResponse, null, 2));
        const comments = commentsResponse.items;
        console.log(`Found ${comments.length} comments.`);

        const headers = ['Name', 'LinkedIn URL', 'Current Company', 'Role', 'Company Size', 'Is ICP?', 'Reason'];
        const csvRows = [headers.join(',')];

        // 3. Process each commenter
        for (const comment of comments) {
            const author = comment.author;
            let identifier: string | undefined;

            // Handle different author structures
            if (typeof author === 'object' && author !== null) {
                // Standard object author
                identifier = author.public_identifier || author.provider_id;
            } else if (comment.author_details && comment.author_details.id) {
                // Author is string, but details are in author_details (observed in verifying)
                identifier = comment.author_details.id;
            }

            if (!identifier) {
                console.log('   Skipping comment: No identifier found for author.');
                continue;
            }

            console.log(`Processing user: ${identifier}...`);

            // 3a. Rate Limit: Wait 5 seconds before fetching user data
            await wait(5000);

            try {
                // Fetch User with Retry (1 retry)
                let profile;
                try {
                    profile = await client.getUserProfile(identifier);
                } catch (err) {
                    console.warn(`   Error fetching user ${identifier}. Retrying in 3s...`);
                    await wait(3000);
                    try {
                        profile = await client.getUserProfile(identifier);
                    } catch (retryErr) {
                        console.error(`   Failed to fetch user ${identifier} after retry. Skipping.`);
                        continue; // Disqualify/Skip logic
                    }
                }

                // Identify Current Company ID
                // Logic: Job is current if 'current' is true OR 'end' is null/empty
                const currentJob = profile.work_experience?.find(job => job.current === true || !job.end);

                let companyProfile: CompanyProfile | null = null;

                if (currentJob && currentJob.company_id) {
                    try {
                        // Fetch Company with Retry (1 retry)
                        // console.log(`   Fetching company: ${currentJob.company} (${currentJob.company_id})...`);
                        companyProfile = await client.getCompanyProfile(currentJob.company_id as string);
                    } catch (e) {
                        console.warn(`   Error fetching company ${currentJob.company}. Retrying in 3s...`);
                        await wait(3000);
                        try {
                            companyProfile = await client.getCompanyProfile(currentJob.company_id as string);
                        } catch (retryCompErr) {
                            console.warn(`   Failed to fetch company details for ${currentJob.company} after retry.`);
                            // Proceed without company profile (Qualify logic handles this)
                        }
                    }
                } else {
                    // console.log('   No current company ID found on profile.');
                }

                // Qualify
                const qualification = qualifier.qualify(profile, companyProfile);

                // Prepare Output Data
                const name = `${profile.first_name} ${profile.last_name}`;
                const linkedInUrl = profile.public_profile_url || `https://linkedin.com/in/${profile.public_identifier}`;
                const companyName = currentJob?.company || 'N/A';
                const role = currentJob?.position || 'N/A';
                const size = companyProfile?.size || companyProfile?.employee_count?.toString() || 'Unknown';
                const isIcp = qualification.isQualified ? 'SIM' : 'NÃO';
                const reasons = qualification.reason.join('; ').replace(/,/g, ' '); // escape commas

                console.log(`   => ICP: ${isIcp} (${reasons})`);

                // Add to CSV
                const row = [
                    `"${name}"`,
                    `"${linkedInUrl}"`,
                    `"${companyName}"`,
                    `"${role}"`,
                    `"${size}"`,
                    `"${isIcp}"`,
                    `"${reasons}"`
                ];
                csvRows.push(row.join(','));

            } catch (err) {
                console.error(`Failed to process user ${identifier}:`, err);
            }
        }

        // Write CSV
        const reportFilename = `report_leads_${LINKEDIN_POST_ID.split(':').pop()}.csv`; // Extract numeric ID
        const outputPath = path.join(__dirname, '..', reportFilename);
        fs.writeFileSync(outputPath, csvRows.join('\n'));
        console.log(`\n[Done] Report generated at: ${outputPath}`);

    } catch (error) {
        console.error('Workflow failed:', error);
        process.exit(1);
    }
}

main();
