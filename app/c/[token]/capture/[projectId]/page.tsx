'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import AnnotationCanvas, { TextAnnotation } from '@/components/AnnotationCanvas';
import { firstLoadableUrl } from '@/lib/origin-match';

interface Project {
  id: number;
  client_id: number;
  name: string;
  url: string;
}

// The capture canvas for one project. The canvas fills the viewport with
// absolutely-positioned layers, so context comes from a floating pill (top
// left — the drawing toolbar owns top center) instead of a layout header.
export default function CaptureCanvas() {
  const params = useParams();
  const router = useRouter();
  const token = params.token as string;
  const projectId = parseInt(params.projectId as string);

  const [project, setProject] = useState<Project | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const response = await fetch(`/api/projects?token=${token}`);
        if (!response.ok) {
          setError('Invalid access link');
          setLoading(false);
          return;
        }
        const projectData: Project[] = await response.json();
        const currentProject = projectData.find(p => p.id === projectId);
        if (!currentProject) {
          setError('Project not found');
          setLoading(false);
          return;
        }
        setProject(currentProject);
        setLoading(false);
      } catch (err) {
        console.error('Error fetching data:', err);
        setError('Failed to load project');
        setLoading(false);
      }
    }
    fetchData();
  }, [token, projectId]);

  const handleViewComments = () => {
    router.push(`/c/${token}/comments`);
  };

  const handleSave = async (imageData: string, textAnnotations: TextAnnotation[]) => {
    if (!project) return;

    setIsSaving(true);
    try {
      const response = await fetch(`/api/comments?token=${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: firstLoadableUrl(project.url),
          // pageSection is auto-extracted from URL path
          imageData,
          textAnnotations,
          priority: 'med',
          priorityNumber: 0,
          assignee: 'Unassigned',
          projectId: project.id,
        }),
      });

      if (!response.ok) throw new Error('Failed to save');
    } catch (error) {
      console.error('Error saving comment:', error);
      alert('Failed to save comment. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-purple-50">
        <div className="bg-white p-8 rounded-xl shadow-xl">
          <p className="text-lg text-gray-700">Loading project...</p>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-red-50 to-orange-50">
        <div className="bg-white p-8 rounded-xl shadow-xl text-center">
          <h1 className="text-2xl font-bold text-red-600 mb-4">Error</h1>
          <p className="text-gray-600">{error || 'Project not found'}</p>
          <Link
            href={`/c/${token}/comments`}
            className="mt-4 inline-block px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
          >
            Back to Comments
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Floating context pill — where am I, and the way back */}
      <div className="absolute top-4 left-4 z-50 flex items-center gap-2 bg-white shadow-lg rounded-full pl-2 pr-3 py-1.5 opacity-80 hover:opacity-100 transition-opacity">
        <Link
          href={`/c/${token}/comments`}
          className="text-sm text-blue-600 hover:text-blue-800 font-medium whitespace-nowrap"
          title="Back to comments"
        >
          ← Comments
        </Link>
        <span className="text-gray-300">|</span>
        <span className="text-sm text-gray-700 font-medium truncate max-w-[30vw]">{project.name}</span>
      </div>

      {/* Saving overlay */}
      {isSaving && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center">
          <div className="bg-white p-6 rounded-lg shadow-xl">
            <p className="text-lg">Saving...</p>
          </div>
        </div>
      )}

      <AnnotationCanvas
        onSave={handleSave}
        onViewComments={handleViewComments}
        iframeUrl={firstLoadableUrl(project.url)}
      />
    </div>
  );
}
