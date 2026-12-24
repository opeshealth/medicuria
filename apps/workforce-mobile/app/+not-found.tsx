/** A wrong or old address leads to the first page. */
import React from 'react';
import { Redirect } from 'expo-router';

/** An old or wrong address (an old message, a page that moved) leads to the first page, which goes on to the person's own home. */
export default function NotFound() { return <Redirect href="/" />; }
