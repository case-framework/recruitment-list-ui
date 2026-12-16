import type { NextConfig } from "next";


// Hosts other than localhost that may load `next dev`'s scripts and hot reload, comma-separated
// (for example a remote test machine's name). Only used by the dev server.
const allowedDevOrigins = process.env.ALLOWED_DEV_ORIGINS?.split(',').map((host) => host.trim()).filter(Boolean);

const nextConfig: NextConfig = {
    ...(allowedDevOrigins?.length ? { allowedDevOrigins } : {}),
    experimental: {
        serverActions: {
            bodySizeLimit: '10mb',
        },
    },
    async headers() {
        return [
            {
                source: '/(.*?)',
                headers: [
                    {
                        key: 'X-Frame-Options',
                        value: process.env.HEADER_X_FRAME_OPTIONS || 'SAMEORIGIN',
                    },
                    {
                        key: 'Permissions-Policy',
                        value: process.env.HEADER_PERMISSIONS_POLICY || 'camera=(), microphone=(), geolocation=()',
                    },
                    {
                        key: 'X-Content-Type-Options',
                        value: 'nosniff',
                    },
                    {
                        key: 'Referrer-Policy',
                        value: 'origin-when-cross-origin',
                    },
                ],
            },
        ]
    },
};

export default nextConfig;
