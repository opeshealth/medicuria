/** The sign-in form, opened from inside the app. */
import React from 'react';
import { SignInPage } from '../../src/signin/SignInPage';

/** The same page as the first page of the app, for a link from inside it (a new sign-in for the offline copy, for example). */
export default function StaffSignIn() { return <SignInPage keepPage />; }
