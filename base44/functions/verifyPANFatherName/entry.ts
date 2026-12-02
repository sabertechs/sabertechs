import { createClientFromRequest } from 'npm:@base44/sdk@0.8.4';
import { can } from '../../shared/permissions.ts';

const DEEPVUE_PAN_TO_FATHERNAME_URL = 'https://production.deepvue.tech/v1/verification/pan-to-fathername';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!(await can(base44, user, 'hr.api_verification'))) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { pan_number } = await req.json();

    if (!pan_number) {
      return Response.json({ error: 'PAN number is required' }, { status: 400 });
    }

    const clientSecret = Deno.env.get('DEEPVUE_CLIENT_SECRET');
    if (!clientSecret) {
      return Response.json({ error: 'API credentials not configured' }, { status: 500 });
    }

    const tokenResponse = await base44.asServiceRole.functions.invoke('getDeepvueToken', {});
    if (!tokenResponse.data.success) {
      throw new Error('Failed to get access token');
    }
    const accessToken = tokenResponse.data.access_token;

    const params = new URLSearchParams({ pan_number });
    const fullUrl = `https://production.deepvue.tech/v1/verification/pan-to-fathername?${params.toString()}`;

    console.log('PAN to Father Name Request:', { url: fullUrl, pan: pan_number });

    const response = await fetch(fullUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Deepvue-Origin': 'sabertechs',
        'Authorization': `Bearer ${accessToken}`,
        'x-api-key': clientSecret
      }
    });

    const result = await response.json();

    console.log('PAN to Father Name Response:', { status: response.status, data: result });

    const d = result?.data || {};
    const succeeded = response.ok && result?.sub_code === 'SUCCESS' && !!d.father_name;

    if (!succeeded) {
      return Response.json({
        success: false,
        statusCode: response.status,
        error: result?.message || 'PAN to Father Name lookup failed',
        sub_code: result?.sub_code || null,
        data: d,
        raw: result
      });
    }

    return Response.json({
      success: true,
      statusCode: response.status,
      transaction_id: result.transaction_id,
      data: {
        pan_number,
        father_name: d.father_name,
        full_name: d.full_name || null,
        full_name_split: d.full_name_split || [],
        individual_pan: d.individual_pan ?? null
      },
      raw: result
    });

  } catch (error) {
    console.error('PAN to Father Name Error:', error);
    return Response.json({ error: error.message, success: false }, { status: 500 });
  }
});