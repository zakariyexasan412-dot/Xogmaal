-- ============================================================================
-- XOGMAAL MANAGEMENT SYSTEM - SEED DATA SCRIPT
-- Database: xogmaal_management_system
-- ============================================================================

USE `xogmaal_management_system`;

SET FOREIGN_KEY_CHECKS = 0;

-- 1. SEED ROLES
INSERT INTO `roles` (`id`, `name`, `description`) VALUES
(1, 'SuperAdmin', 'Global SaaS Super Administrator'),
(2, 'SchoolAdmin', 'School Administrator'),
(3, 'Teacher', 'Academic Instructor'),
(4, 'Accountant', 'Financial Officer'),
(5, 'Parent', 'Student Parent/Guardian'),
(6, 'Student', 'Enrolled Student')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- 2. SEED PERMISSIONS
INSERT INTO `permissions` (`id`, `code`, `name`, `category`, `description`) VALUES
(1, 'manage_schools', 'Manage Schools', 'System', 'Create and modify school accounts'),
(2, 'manage_users', 'Manage Users', 'User', 'Create and modify user accounts'),
(3, 'manage_students', 'Manage Students', 'Academic', 'Create, update, and delete student records'),
(4, 'manage_teachers', 'Manage Teachers', 'Academic', 'Create, update, and delete teacher records'),
(5, 'manage_attendance', 'Manage Attendance', 'Academic', 'Mark and update attendance records'),
(6, 'manage_fees', 'Manage Fees & Finance', 'Finance', 'Collect payments and manage invoices'),
(7, 'manage_exams', 'Manage Exams & Marks', 'Academic', 'Create exams and enter marks'),
(8, 'view_reports', 'View System Reports', 'Reports', 'Generate and view academic and financial reports')
ON DUPLICATE KEY UPDATE `code` = VALUES(`code`);

-- 3. SEED SCHOOLS
INSERT INTO `schools` (`id`, `code`, `name`, `address`, `phone`, `email`, `status`) VALUES
('global', 'HQ-000', 'Xogmaal SaaS HeadQuarters', 'Mogadishu, Somalia', '+252610000000', 'hq@xogmaal.so', 'Active'),
('school_1', 'SCH-001', 'Al-Awal Primary & Secondary School', 'Hoddan, Mogadishu', '+252615000000', 'info@alawal.edu.so', 'Active'),
('school_2', 'SCH-002', 'Banadir International Academy', 'K4, Hodan, Mogadishu', '+252615551122', 'info@banadiracademy.edu.so', 'Active'),
('school_3', 'SCH-003', 'Zamzam Primary & Secondary School', 'Km4, Wadajir, Mogadishu', '+252615553344', 'contact@zamzam.edu.so', 'Active'),
('school_4', 'SCH-004', 'Hargeisa Science & Technology School', '26 June District, Hargeisa', '+252634445566', 'admin@hargeisascience.edu.so', 'Active')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- 4. SEED USERS ACROSS SCHOOLS
INSERT INTO `users` (`id`, `school_id`, `username`, `email`, `password_hash`, `role_id`, `role_name`, `full_name`, `phone`, `status`) VALUES
-- SaaS SuperAdmin
('usr_super_1', 'global', 'super', 'admin@xogmaal.so', '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918', 1, 'SuperAdmin', 'Main Developer SuperAdmin', '+252610000000', 'Active'),

-- School 1: Al-Awal
('usr_admin_1', 'school_1', 'admin', 'admin@alawal.edu.so', '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918', 2, 'SchoolAdmin', 'Al-Awal Administrator', '+252615000000', 'Active'),
('usr_teacher_1', 'school_1', 'teacher_alawal', 'teacher@alawal.edu.so', '13550e58d927a7c1a8e1dfc14532b2d2f703eb15d59048c1a6b0cfa0b86a8775', 3, 'Teacher', 'Ahmed Ali (Lead Teacher)', '+252615551111', 'Active'),
('usr_accountant_1', 'school_1', 'accountant_alawal', 'finance@alawal.edu.so', '14068ad2641775796c40a794b6552a4e21a711ef84f0bc2e2a0fbcf7c27a296b', 4, 'Accountant', 'Hawa Jama (Accountant)', '+252615552222', 'Active'),

-- School 2: Banadir International Academy
('usr_admin_2', 'school_2', 'admin_banadir', 'admin@banadiracademy.edu.so', '5b9fa961ef0a6493b827e6e580e0fb9b0ce35e72d2aa62f5581f185c7c22e434', 2, 'SchoolAdmin', 'Dr. Mohamed Abdi (Head Admin)', '+252615551122', 'Active'),
('usr_teacher_2', 'school_2', 'teacher_banadir', 'hassan@banadiracademy.edu.so', '88ff8856b377b7f1ec01c79a557ed391bf3950ef313cf2d733e8b7d90fa6e121', 3, 'Teacher', 'Prof. Hassan Farah', '+252615551133', 'Active'),
('usr_accountant_2', 'school_2', 'accountant_banadir', 'accounts@banadiracademy.edu.so', '4d4cb0d8ebc180838891d4e08cf8be8a12d1b7cf4cbcf99ef3d077dd08b06606', 4, 'Accountant', 'Amina Warsame', '+252615551144', 'Active'),
('usr_parent_2', 'school_2', 'parent_banadir', 'parent.dahir@gmail.com', 'bbbb2e4cf0c090be4cbb9d298379c677610196ce22a10be69bd1bdfbcf1b70eb', 5, 'Parent', 'Dahir Ali Hassan', '+252615551155', 'Active'),

-- School 3: Zamzam Primary & Secondary School
('usr_admin_3', 'school_3', 'admin_zamzam', 'admin@zamzam.edu.so', '5b9fa961ef0a6493b827e6e580e0fb9b0ce35e72d2aa62f5581f185c7c22e434', 2, 'SchoolAdmin', 'Sheikh Yusuf Hassan', '+252615553344', 'Active'),
('usr_teacher_3', 'school_3', 'teacher_zamzam', 'maryam@zamzam.edu.so', '88ff8856b377b7f1ec01c79a557ed391bf3950ef313cf2d733e8b7d90fa6e121', 3, 'Teacher', 'Maryam Nur Omar', '+252615553355', 'Active'),
('usr_accountant_3', 'school_3', 'accountant_zamzam', 'finance@zamzam.edu.so', '4d4cb0d8ebc180838891d4e08cf8be8a12d1b7cf4cbcf99ef3d077dd08b06606', 4, 'Accountant', 'Osman Ibrahim', '+252615553366', 'Active'),
('usr_parent_3', 'school_3', 'parent_zamzam', 'faduma.elmi@gmail.com', 'bbbb2e4cf0c090be4cbb9d298379c677610196ce22a10be69bd1bdfbcf1b70eb', 5, 'Parent', 'Faduma Elmi', '+252615553377', 'Active'),

-- School 4: Hargeisa Science & Technology School
('usr_admin_4', 'school_4', 'admin_hargeisa', 'admin@hargeisascience.edu.so', '5b9fa961ef0a6493b827e6e580e0fb9b0ce35e72d2aa62f5581f185c7c22e434', 2, 'SchoolAdmin', 'Eng. Abdillahi Jama', '+252634445566', 'Active'),
('usr_teacher_4', 'school_4', 'teacher_hargeisa', 'khadra@hargeisascience.edu.so', '88ff8856b377b7f1ec01c79a557ed391bf3950ef313cf2d733e8b7d90fa6e121', 3, 'Teacher', 'Khadra Ahmed Said', '+252634445577', 'Active'),
('usr_accountant_4', 'school_4', 'accountant_hargeisa', 'accounts@hargeisascience.edu.so', '4d4cb0d8ebc180838891d4e08cf8be8a12d1b7cf4cbcf99ef3d077dd08b06606', 4, 'Accountant', 'Mustafe Ismail', '+252634445588', 'Active')
ON DUPLICATE KEY UPDATE `username` = VALUES(`username`);

-- 5. SEED PAYMENT METHODS
INSERT INTO `payment_methods` (`id`, `name`, `is_active`) VALUES
(1, 'EVC_Plus', 1),
(2, 'Zaad', 1),
(3, 'Sahal', 1),
(4, 'Bank', 1),
(5, 'Cash', 1)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

-- 6. SEED GRADE SYSTEM
INSERT INTO `grade_system` (`id`, `school_id`, `grade`, `mark_from`, `mark_upto`, `comment`) VALUES
('grd_1', 'school_1', 'A+', 90.00, 100.00, 'Excellent'),
('grd_2', 'school_1', 'A', 80.00, 89.99, 'Very Good'),
('grd_3', 'school_1', 'B', 70.00, 79.99, 'Good'),
('grd_4', 'school_1', 'C', 60.00, 69.99, 'Average'),
('grd_5', 'school_1', 'D', 50.00, 59.99, 'Pass'),
('grd_6', 'school_1', 'F', 0.00, 49.99, 'Fail')
ON DUPLICATE KEY UPDATE `grade` = VALUES(`grade`);

SET FOREIGN_KEY_CHECKS = 1;
