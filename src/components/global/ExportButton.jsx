import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Backdrop, Button, CircularProgress, Typography } from '@mui/material';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import { EXPORT_SKIP_ATTR, exportRoot } from '@/utils/sims/excelExport.js';

/**
 * The one download button of a calculator screen. Exports everything shown
 * under `getRoot()` (tables, inputs, charts) as a multi-sheet .xlsx.
 *
 * While the file is being built a full-screen loader shows what is happening.
 * `onExport(progress)` replaces the default when a screen builds its own
 * workbook (e.g. the upload checks, or the full project across tabs); call
 * `progress('text')` to update the loader message.
 */
export default function ExportButton({ getRoot, fileName, extraSheets, onExport, label = 'Download Excel' }) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    const handleClick = async () => {
        setError('');
        setBusy(true);
        setMessage('Preparing your Excel file…');
        try {
            if (onExport) await onExport(setMessage);
            else {
                setMessage('Reading the tables and charts on screen…');
                await exportRoot(getRoot(), fileName, extraSheets ? extraSheets() : []);
            }
        } catch (err) {
            setError(err?.message || 'Could not create the Excel file.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <span {...{ [EXPORT_SKIP_ATTR]: '' }} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Button
                variant="outlined"
                size="small"
                onClick={handleClick}
                disabled={busy}
                startIcon={<DownloadOutlined />}
            >
                {busy ? 'Preparing…' : label}
            </Button>
            {error && <span style={{ color: '#b91c1c', fontSize: 13 }}>{error}</span>}
            {busy && createPortal(
                <Backdrop open sx={{ zIndex: (theme) => theme.zIndex.modal + 1, color: '#fff', flexDirection: 'column', gap: 2 }}>
                    <CircularProgress color="inherit" />
                    <Typography sx={{ fontSize: 18 }}>{message}</Typography>
                    <Typography sx={{ fontSize: 14, opacity: 0.8 }}>This can take a few seconds.</Typography>
                </Backdrop>,
                document.body,
            )}
        </span>
    );
}
