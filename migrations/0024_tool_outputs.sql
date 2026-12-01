-- 多模态 AI 工具站：支持单/多文件输出（outputs_json）与输入元数据（input_meta_json，如模式、文件名、音视频时长）
ALTER TABLE generations ADD COLUMN outputs_json TEXT;
ALTER TABLE generations ADD COLUMN input_meta_json TEXT;
