import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import Markdown from 'react-native-markdown-display';
import { marked } from 'marked';

type ProspectInput = {
  prospectName: string;
  occupation: string;
  location: string;
  spouseName: string;
  education: string;
  knownFamily: string;
  knownAssets: string;
  officerNotes: string;
};

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:8000';

const initialForm: ProspectInput = {
  prospectName: '',
  occupation: '',
  location: '',
  spouseName: '',
  education: '',
  knownFamily: '',
  knownAssets: '',
  officerNotes: '',
};

const fields: Array<{
  key: keyof ProspectInput;
  label: string;
  placeholder: string;
  multiline?: boolean;
}> = [
  { key: 'prospectName', label: 'Prospect Name', placeholder: 'Jane A. Doe' },
  { key: 'occupation', label: 'Occupation', placeholder: 'Founder, CEO, investor, trustee...' },
  { key: 'location', label: 'Location', placeholder: 'City, state, country' },
  { key: 'spouseName', label: 'Spouse / Partner', placeholder: 'Optional' },
  { key: 'education', label: 'Education', placeholder: 'Degrees, institutions, class years' },
  { key: 'knownFamily', label: 'Known Family', placeholder: 'Children, family ties, household context', multiline: true },
  { key: 'knownAssets', label: 'Known Assets', placeholder: 'Real estate, business ownership, public holdings', multiline: true },
  { key: 'officerNotes', label: 'Officer Notes', placeholder: 'Relationship context, prior visits, interests, strategy notes', multiline: true },
];

export default function App() {
  const [form, setForm] = useState<ProspectInput>(initialForm);
  const [crmDataCsv, setCrmDataCsv] = useState('');
  const [crmFileName, setCrmFileName] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [markdownDossier, setMarkdownDossier] = useState('');

  const canSubmit = useMemo(
    () => form.prospectName.trim().length > 0 && !isGenerating,
    [form.prospectName, isGenerating],
  );

  const updateField = (key: keyof ProspectInput, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const pickCrmFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/plain', 'text/*', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const file = result.assets[0];
      const contents = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      setCrmDataCsv(contents);
      setCrmFileName(file.name ?? 'Slate export');
    } catch (error) {
      Alert.alert('Upload failed', error instanceof Error ? error.message : 'Unable to read the selected file.');
    }
  };

  const generateDossier = async () => {
    if (!form.prospectName.trim()) {
      Alert.alert('Prospect name required', 'Enter a prospect name before generating a dossier.');
      return;
    }

    setIsGenerating(true);
    setMarkdownDossier('');

    try {
      const response = await fetch(`${API_BASE_URL}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, crmDataCsv }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.detail ?? 'The dossier request failed.');
      }

      setMarkdownDossier(payload.markdown_dossier);
    } catch (error) {
      Alert.alert('Generation failed', error instanceof Error ? error.message : 'Unable to generate the dossier.');
    } finally {
      setIsGenerating(false);
    }
  };

  const exportPdf = async () => {
    if (!markdownDossier) {
      return;
    }

    try {
      const body = await marked.parse(markdownDossier);
      const html = `
        <!doctype html>
        <html>
          <head>
            <meta charset="utf-8" />
            <style>
              body {
                color: #0f172a;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                line-height: 1.55;
                padding: 36px;
              }
              h1, h2, h3 { color: #0b1f3a; margin-top: 24px; }
              h1 { border-bottom: 3px solid #1d4ed8; padding-bottom: 10px; }
              strong { color: #111827; }
              table { border-collapse: collapse; margin: 18px 0; width: 100%; }
              th { background: #0b1f3a; color: #fff; text-align: left; }
              th, td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; }
              blockquote { border-left: 4px solid #1d4ed8; color: #334155; margin-left: 0; padding-left: 14px; }
            </style>
          </head>
          <body>${body}</body>
        </html>
      `;

      const pdf = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(pdf.uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Save VikingProspect dossier',
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('PDF created', pdf.uri);
      }
    } catch (error) {
      Alert.alert('PDF export failed', error instanceof Error ? error.message : 'Unable to create the PDF.');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-100">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView className="flex-1" contentContainerClassName="px-5 pb-10 pt-5">
          <View className="mb-6 rounded-lg bg-[#0B1F3A] px-5 py-6">
            <Text className="text-sm font-semibold uppercase tracking-widest text-blue-200">
              VikingProspect AI
            </Text>
            <Text className="mt-2 text-3xl font-bold text-white">Prospect Intelligence Briefing</Text>
            <Text className="mt-3 text-base leading-6 text-slate-200">
              Generate a Capacity, Affinity, and Access dossier from officer notes and Slate CRM context.
            </Text>
          </View>

          <View className="rounded-lg border border-slate-200 bg-white p-4">
            <Text className="mb-4 text-xl font-semibold text-slate-900">Prospect Inputs</Text>

            {fields.map((field) => (
              <View key={field.key} className="mb-4">
                <Text className="mb-2 text-sm font-semibold text-slate-700">{field.label}</Text>
                <TextInput
                  className={[
                    'rounded-md border border-slate-300 bg-white px-3 py-3 text-base text-slate-900',
                    field.multiline ? 'min-h-[104px]' : 'h-12',
                  ].join(' ')}
                  multiline={field.multiline}
                  placeholder={field.placeholder}
                  placeholderTextColor="#94a3b8"
                  textAlignVertical={field.multiline ? 'top' : 'center'}
                  value={form[field.key]}
                  onChangeText={(value) => updateField(field.key, value)}
                />
              </View>
            ))}

            <View className="mb-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
              <Text className="mb-2 text-sm font-semibold text-slate-700">Slate CRM Export</Text>
              <Text className="mb-3 text-sm leading-5 text-slate-600">
                Upload a CSV or text export. The backend will ask Gemini to render the CRM data as a clean Markdown table.
              </Text>
              <Pressable
                className="h-12 items-center justify-center rounded-md bg-slate-900 px-4"
                onPress={pickCrmFile}
              >
                <Text className="font-semibold text-white">{crmFileName ? 'Replace CRM File' : 'Select CSV / Text File'}</Text>
              </Pressable>
              {!!crmFileName && (
                <Text className="mt-3 text-sm font-medium text-slate-700">
                  Attached: {crmFileName} ({crmDataCsv.length.toLocaleString()} characters)
                </Text>
              )}
            </View>

            <Pressable
              className={`h-14 items-center justify-center rounded-md px-5 ${canSubmit ? 'bg-blue-700' : 'bg-slate-400'}`}
              disabled={!canSubmit}
              onPress={generateDossier}
            >
              {isGenerating ? (
                <View className="flex-row items-center">
                  <ActivityIndicator color="#ffffff" />
                  <Text className="ml-3 font-semibold text-white">Generating dossier...</Text>
                </View>
              ) : (
                <Text className="text-base font-bold text-white">Generate Dossier</Text>
              )}
            </Pressable>
          </View>

          {!!markdownDossier && (
            <View className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
              <View className="mb-4 flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-xl font-semibold text-slate-900">Generated Dossier</Text>
                <Pressable className="rounded-md bg-[#0B1F3A] px-4 py-3" onPress={exportPdf}>
                  <Text className="font-semibold text-white">Save as PDF</Text>
                </Pressable>
              </View>

              <Markdown
                style={{
                  body: { color: '#0f172a', fontSize: 15, lineHeight: 23 },
                  heading1: { color: '#0b1f3a', fontSize: 26, fontWeight: '800', marginBottom: 12 },
                  heading2: { color: '#0b1f3a', fontSize: 22, fontWeight: '700', marginTop: 18, marginBottom: 8 },
                  heading3: { color: '#1e293b', fontSize: 18, fontWeight: '700', marginTop: 14, marginBottom: 6 },
                  bullet_list: { marginBottom: 10 },
                  ordered_list: { marginBottom: 10 },
                  strong: { color: '#020617', fontWeight: '800' },
                  table: { borderColor: '#cbd5e1', borderWidth: 1, marginVertical: 12 },
                  th: { backgroundColor: '#0B1F3A', color: '#ffffff', fontWeight: '700', padding: 8 },
                  td: { borderColor: '#cbd5e1', borderWidth: 1, padding: 8 },
                  blockquote: { backgroundColor: '#f8fafc', borderColor: '#1d4ed8', borderLeftWidth: 4, paddingHorizontal: 12 },
                }}
              >
                {markdownDossier}
              </Markdown>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
