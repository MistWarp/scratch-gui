/* eslint-disable max-len */
import {LEGAL} from './config.js';

const classroomSubprocessors = () => `
Last updated ${LEGAL.effectiveDate}.

This page lists every company that handles student data for MistWarp Classroom, and the other services the editor contacts. We announce changes here and on the Classroom page at least 30 days before a new sub-processor starts handling student data, as the [Data Processing Agreement](/classroom/dpa) requires.

## Sub-processors

- **Cloudflare, Inc.**, United States, with a global network. It hosts the MistWarp website, carries and encrypts all traffic to MistWarp, stores project files in Cloudflare R2, and runs the live collaboration server for group projects and presentations. It handles all student data while it travels, and project files while they are stored. A live session's project, and the names of the people in it, are kept on the live collaboration server while the session is open and are deleted 15 minutes after everyone has left. Transfers are covered by Cloudflare's Data Processing Addendum, including the UK International Data Transfer Addendum.

## Run by MistWarp

- **Rotur** (rotur.dev), MistWarp's parent service, run by the same operator. It provides teachers' accounts, sign-in and notifications outside Classroom. It receives no student data: student accounts are not Rotur accounts, and classroom notifications stay inside MistWarp.
- **The MistWarp API and database**, on MistWarp's own server in the United Kingdom. It stores accounts, classes, assignments, submissions and project records.
- **The live collaboration server** at collab.mistwarp.org, which runs on Cloudflare. In live group work and presentations, each browser connects only to this server, so people in a session never see each other's IP addresses. It passes on project changes and cursors as they happen, and keeps a copy of the open project so that nobody's work is lost when a connection drops. That copy is deleted 15 minutes after everyone has left. Only students in the class and its teachers can join.

## Public services the editor contacts

These services send files to the editor. They see the device's IP address, like any website, but receive no student names, accounts or work.

- **TurboWarp extension gallery** (extensions.turbowarp.org), when a student opens the extension library.
- **MistWarp extension gallery** (extensions.mistium.com), run by MistWarp.
- **Scratch asset server** (assets.scratch.mit.edu), run by the Scratch Foundation, for images and sounds in the sprite, costume and sound libraries.

## Services some blocks use

A few Scratch blocks work by sending what is in the block to an outside service. They only do this when a project uses them, and they never send the student's name or account. Teachers who do not want this can ask students not to use these extensions.

- **Text to Speech** sends the words to be spoken to the Scratch Foundation's speech service (synthesis-service.scratch.mit.edu).
- **Translate** sends the words to be translated to TurboWarp's translation service (trampoline.turbowarp.org).
- **Hardware extensions** (micro:bit, LEGO, and Go Direct Force and Acceleration) contact the Scratch Foundation's device service (device-manager.scratch.mit.edu) to find the device.
- **Face Sensing** downloads its face detection code from jsDelivr (cdn.jsdelivr.net). The camera image stays on the device.
- **Other extensions from the galleries** above may contact the services they are built for. Students cannot load extensions from anywhere else.

## Services used for teachers only

For this service, MistWarp is the controller of the teacher's own information. It receives no student data.

- **Stripe, Inc.**, which takes card payments for Classroom plans. It receives the teacher's MistWarp user ID and the payment details the teacher enters on Stripe's own checkout page.
`.trim();

export default classroomSubprocessors;
