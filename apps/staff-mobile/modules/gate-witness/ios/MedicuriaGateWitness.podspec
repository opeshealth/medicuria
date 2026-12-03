Pod::Spec.new do |s|
  s.name = 'MedicuriaGateWitness'
  s.version = '1.0.0'
  s.summary = 'Managed gate handset client identity for attendance scans'
  s.homepage = 'https://github.com/exerateanalytical/medicuria'
  s.author = 'Medicuria'
  s.license = { :type => 'Proprietary' }
  s.platform = :ios, '15.1'
  s.swift_version = '5.9'
  s.source = { :git => s.homepage + '.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
