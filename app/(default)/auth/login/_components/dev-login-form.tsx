'use client'

import { LoadingButton } from '@/components/c-ui/loading-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signIn } from 'next-auth/react';
import React, { useState, useTransition } from 'react';

// Shown only when DEV_LOGIN_USERS is set (see lib/dev-login.ts).
const DevLoginForm: React.FC<{ redirectTo: string }> = ({ redirectTo }) => {
    const [error, setError] = useState<string | undefined>();
    const [isPending, startTransition] = useTransition();

    const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError(undefined);
        startTransition(async () => {
            const result = await signIn('dev-login', {
                email: data.get('email'),
                password: data.get('password'),
                redirect: false,
                // Not the default, this page's URL: an ?error= left there by a failed login would count as this one's.
                redirectTo: '/',
            });
            if (!result || result.error) {
                setError(
                    result?.error === 'CredentialsSignin'
                        ? 'Wrong email or password.'
                        : 'Could not sign in: the recruitment list API did not accept the login. Is it running?'
                );
                return;
            }
            // Only within this app, so the login can't send anyone elsewhere.
            const target = new URL(redirectTo, window.location.origin);
            window.location.href = target.origin === window.location.origin ? target.href : '/';
        });
    };

    return (
        // post: when the page's scripts don't load, the browser submits the form itself, and get would put the
        // password in the URL.
        <form
            method='post'
            onSubmit={onSubmit}
            className='flex flex-col gap-3 rounded-md border border-dashed border-amber-500 p-4 text-left'
        >
            <p className='text-sm text-muted-foreground'>
                Development login: on because DEV_LOGIN_USERS is set.
            </p>
            <div className='flex flex-col gap-1.5'>
                <Label htmlFor='dev-login-email'>Email</Label>
                <Input id='dev-login-email' name='email' type='email' autoComplete='username' required />
            </div>
            <div className='flex flex-col gap-1.5'>
                <Label htmlFor='dev-login-password'>Password</Label>
                <Input id='dev-login-password' name='password' type='password' autoComplete='current-password' required />
            </div>
            {error && <p role='alert' className='text-sm text-destructive'>{error}</p>}
            <LoadingButton type='submit' variant='outline' className='w-full' isLoading={isPending}>
                Log in with email and password
            </LoadingButton>
        </form>
    );
};

export default DevLoginForm;
