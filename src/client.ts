import axios, { AxiosInstance } from 'axios';

export interface UnipileConfig {
    baseUrl: string;
    accessToken: string;
    accountId: string;
}

export interface CommentAuthor {
    provider_id?: string;
    public_identifier?: string;
    profile_pic_url?: string;
    is_verified?: boolean;
}

export interface Comment {
    object: string;
    author: CommentAuthor | string | null;
    author_details?: {
        id: string;
        is_company?: boolean;
        headline?: string;
        profile_url?: string;
    };
    text: string;
}

export interface CommentListResponse {
    object: string;
    items: Comment[];
    cursor?: string;
    total_items?: number;
}

export interface UserProfile {
    provider: string;
    provider_id: string;
    public_identifier?: string;
    first_name?: string;
    last_name?: string;
    headline?: string;
    location?: string;
    work_experience?: WorkExperience[];
    about?: string;
    profile_picture_url?: string;
    public_profile_url?: string;
}

export interface CompanyProfile {
    name: string;
    size?: string; // e.g. "11-50 employees" or "1001-5000 employees"
    employee_count?: number; // Exact count if available
    industry?: string;
    description?: string;
    linkedin_url?: string;
}

export interface Post {
    id: string;
    social_id: string;
    comment_counter: number;
    text: string;
    author: {
        public_identifier: string;
        name: string;
    };
}

export interface WorkExperience {
    position: string;
    company: string;
    company_id?: string;
    company_url?: string;
    start?: string;
    end?: string | null;
    current?: boolean; // API might not return this, derive from 'end'
    description?: string;
}

export class UnipileClient {
    private client: AxiosInstance;
    private accountId: string;

    constructor(config: UnipileConfig) {
        this.accountId = config.accountId;
        this.client = axios.create({
            baseURL: config.baseUrl,
            headers: {
                'X-API-KEY': config.accessToken,
                'Content-Type': 'application/json',
            },
        });
    }

    /**
     * List all comments from a post
     * Endpoint: GET /api/v1/posts/{post_id}/comments
     */
    async getAllPostComments(postId: string, cursor?: string, limit: number = 20): Promise<CommentListResponse> {
        try {
            const response = await this.client.get(`/api/v1/posts/${postId}/comments`, {
                params: {
                    account_id: this.accountId,
                    limit,
                    cursor
                }
            });
            return response.data;
        } catch (error) {
            console.error('Error fetching post comments:', error);
            throw error;
        }
    }

    /**
     * Retrieve a user profile
     * Endpoint: GET /api/v1/users/{identifier}
     */
    async getUserProfile(identifier: string): Promise<UserProfile> {
        try {
            const response = await this.client.get(`/api/v1/users/${identifier}`, {
                params: {
                    account_id: this.accountId,
                    linkedin_sections: ['experience', 'education', 'about']
                }
            });
            return response.data;
        } catch (error) {
            console.error('Error fetching user profile:', error);
            throw error;
        }
    }

    /**
     * Retrieve a company profile
     * Endpoint: GET /api/v1/linkedin/company/{identifier}
     */
    async getCompanyProfile(identifier: string): Promise<CompanyProfile> {
        try {
            const response = await this.client.get(`/api/v1/linkedin/company/${identifier}`, {
                params: {
                    account_id: this.accountId
                }
            });
            return response.data;
        } catch (error) {
            console.error('Error fetching company profile:', error);
            throw error;
        }
    }

    /**
     * Retrieve a post
     * Endpoint: GET /api/v1/posts/{post_id}
     */
    async getPost(postId: string): Promise<Post> {
        try {
            const response = await this.client.get(`/api/v1/posts/${postId}`, {
                params: {
                    account_id: this.accountId
                }
            });
            return response.data;
        } catch (error) {
            console.error('Error fetching post:', error);
            throw error;
        }
    }
}
